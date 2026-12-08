package com.up24.news.media.internal;

import com.up24.news.article.ArticleMediaUsage;
import com.up24.news.identity.Access;
import com.up24.news.media.MediaLibrary;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.services.cloudfront.CloudFrontClient;
import software.amazon.awssdk.services.cloudfront.model.CloudFrontException;
import software.amazon.awssdk.services.cloudfront.model.CreateInvalidationRequest;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"up24.automation.scheduling-enabled=false","up24.bootstrap.admin-email="})
class MediaStorageTest {
    private static final Path DIRECTORY=temporaryDirectory();
    @DynamicPropertySource static void storage(DynamicPropertyRegistry properties) {
        properties.add("up24.media.directory",DIRECTORY::toString);
    }
    private static Path temporaryDirectory() {
        try { return Files.createTempDirectory("up24-media-test-"); }
        catch(IOException exception) { throw new IllegalStateException(exception); }
    }
    @Autowired MediaStore store;
    @Autowired BinaryStorage files;
    @Autowired UnusedMediaCleanup cleanup;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;
    private TransactionTemplate tx;
    private UUID actor;
    private byte[] red;
    private byte[] blue;
    private long baseline;
    private final ArticleMediaUsage usage=mock(ArticleMediaUsage.class);
    private final List<String> fixtureIds=new ArrayList<>();

    @BeforeEach void prepare() throws Exception {
        tx=new TransactionTemplate(transactions);
        actor=UUID.randomUUID();
        jdbc.update("INSERT INTO identity_account(id,email,display_name,password_hash,role) VALUES (?,?,?,?,?)",
                actor,"media-"+actor+"@storage.test","Media fixture","{noop}not-used-for-login","REPORTER");
        red=fixture("red"); blue=fixture("blue");
        fixtureIds.add(hash(red)); fixtureIds.add(hash(blue));
        assertThat(fixtureIds).allMatch(id -> store.find(id).isEmpty());
        baseline=store.list(1,1).storedBytes();
    }
    private byte[] fixture(String name) throws IOException {
        try(var input=new ClassPathResource("media/"+name+".webp").getInputStream()) { return input.readAllBytes(); }
    }
    private String hash(byte[] value) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value));
    }
    private MediaService service(long quota) { return new MediaService(store,files,usage,Clock.systemUTC(),quota,cleanup); }
    @AfterEach void clean() throws IOException {
        for(String id:fixtureIds) {
            jdbc.update("DELETE FROM media_asset WHERE id=? AND uploaded_by=?",id,actor);
            if(store.find(id).isEmpty()) files.delete(files.target(id));
            jdbc.update("DELETE FROM media_pending_deletion WHERE asset_id=?",id);
        }
        jdbc.update("DELETE FROM identity_account WHERE id=?",actor);
        fixtureIds.clear();
    }

    @Test void concurrentUploadsCannotExceedQuotaAndAnIdenticalUploadDoesNotChargeAgain() throws Exception {
        long quota=baseline+Math.max(red.length,blue.length);
        var media=service(quota);
        var start=new CountDownLatch(1);
        var results=new ArrayList<String>();
        try(var workers=Executors.newVirtualThreadPerTaskExecutor()) {
            var futures=List.of(red,blue).stream().map(bytes -> workers.submit(() -> {
                start.await();
                try { return tx.execute(status -> media.upload("quota.webp",bytes,1000,actor)).id(); }
                catch(MediaProblem problem) { if(problem.reason==MediaProblem.Reason.QUOTA) return "quota"; throw problem; }
            })).toList();
            start.countDown();
            for(var future:futures) results.add(future.get(15,TimeUnit.SECONDS));
        }
        assertThat(results).filteredOn(value -> value.equals("quota")).hasSize(1);
        String accepted=results.stream().filter(value -> !value.equals("quota")).findFirst().orElseThrow();
        byte[] identical=accepted.equals(hash(red))?red:blue;
        var duplicate=tx.execute(status -> media.upload("renamed.webp",identical,2000,actor));
        assertThat(duplicate.id()).isEqualTo(accepted);
        assertThat(duplicate.name()).isEqualTo("quota.webp");
        assertThat(duplicate.width()).isEqualTo(3);
        assertThat(duplicate.height()).isEqualTo(2);
        assertThat(media.list(1,24).storedBytes()).isEqualTo(baseline+identical.length).isLessThanOrEqualTo(quota);
        assertThat(media.list(1,24).quotaBytes()).isEqualTo(quota);
        try(var entries=Files.list(DIRECTORY)) { assertThat(entries.filter(path -> path.toString().endsWith(".webp")).count()).isEqualTo(1); }
    }

    @Test void referencedImagesAreProtectedAndUnreferencedFilesAreRemovedOnlyAfterCommit() throws Exception {
        var media=service(baseline+red.length);
        var asset=tx.execute(status -> media.upload("report.webp",red,1000,actor));
        var mvc=MockMvcBuilders.standaloneSetup(new MediaController(media,files,mock(Access.class),store)).build();
        String url=asset.url(); String etag="\""+asset.id()+"\"";
        mvc.perform(get(url)).andExpect(status().isOk()).andExpect(header().string("ETag",etag));
        mvc.perform(get(url).header("If-None-Match",etag)).andExpect(status().isNotModified()).andExpect(content().string(""));
        when(usage.inUse(url)).thenReturn(true);
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> media.remove(asset.id())))
                .isInstanceOfSatisfying(MediaProblem.class,problem -> assertThat(problem.reason).isEqualTo(MediaProblem.Reason.IN_USE));
        assertThat(DIRECTORY.resolve(asset.id()+".webp")).exists();
        assertThat(store.find(asset.id())).isPresent();
        when(usage.inUse(url)).thenReturn(false);
        tx.executeWithoutResult(status -> {
            media.remove(asset.id());
            assertThat(DIRECTORY.resolve(asset.id()+".webp")).exists();
            assertThat(store.find(asset.id())).isEmpty();
        });
        assertThat(DIRECTORY.resolve(asset.id()+".webp")).doesNotExist();
        assertThat(media.list(1,24).storedBytes()).isEqualTo(baseline);
        mvc.perform(get(url).header("If-None-Match",etag)).andExpect(status().isNotFound());
    }
    @Test void aFailedPhysicalRemovalIsRetriedAndStillCountsTowardStorageAllowance() throws Exception {
        var broken=mock(BinaryStorage.class);
        doThrow(new IOException("temporary storage failure")).when(broken).delete(any(StorageLocation.class));
        var retry=new UnusedMediaCleanup(store,broken,mock(MediaCacheInvalidation.class));
        var media=new MediaService(store,files,usage,Clock.systemUTC(),baseline+red.length,retry);
        var asset=tx.execute(status -> media.upload("retry.webp",red,1000,actor));
        tx.executeWithoutResult(status -> media.remove(asset.id()));
        assertThat(store.find(asset.id())).isEmpty();
        assertThat(store.deletions(asset.id())).hasSize(1);
        assertThat(media.list(1,24).storedBytes()).isEqualTo(baseline+red.length);
        assertThat(jdbc.queryForObject("SELECT attempts FROM media_pending_deletion WHERE asset_id=?",Integer.class,asset.id())).isEqualTo(1);
        cleanup.removeIfUnreferenced(asset.id());
        assertThat(DIRECTORY.resolve(asset.id()+".webp")).exists();
        jdbc.update("UPDATE media_pending_deletion SET next_attempt_at=CURRENT_TIMESTAMP WHERE asset_id=?",asset.id());
        cleanup.removeIfUnreferenced(asset.id());
        assertThat(store.deletions(asset.id())).isEmpty();
        assertThat(DIRECTORY.resolve(asset.id()+".webp")).doesNotExist();
        assertThat(media.list(1,24).storedBytes()).isEqualTo(baseline);
    }

    @Test void aRetryCannotDeleteAnIdenticalImageWhileItIsBeingUploadedAgain() throws Exception {
        var media=service(baseline+red.length);
        var asset=tx.execute(status -> media.upload("first.webp",red,1000,actor));
        tx.executeWithoutResult(status -> {
            store.lockQuota();
            store.delete(asset.id());
        });

        var deleting=new CountDownLatch(1);
        var uploadStarted=new CountDownLatch(1);
        var storage=mock(BinaryStorage.class);
        doAnswer(call -> {
            deleting.countDown();
            if (!uploadStarted.await(10,TimeUnit.SECONDS)) throw new IOException("Upload worker did not start.");
            files.delete(call.getArgument(0));
            return null;
        }).when(storage).delete(any(StorageLocation.class));
        var worker=new UnusedMediaCleanup(store,storage,mock(MediaCacheInvalidation.class));

        try (var executor=Executors.newVirtualThreadPerTaskExecutor()) {
            var deletion=executor.submit(() -> tx.executeWithoutResult(status -> worker.removeIfUnreferenced(asset.id())));
            var upload=executor.submit(() -> {
                if (!deleting.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("Deletion worker did not start.");
                uploadStarted.countDown();
                return tx.execute(status -> media.upload("again.webp",red,1000,actor));
            });
            deletion.get(15,TimeUnit.SECONDS);
            assertThat(upload.get(15,TimeUnit.SECONDS).id()).isEqualTo(asset.id());
        }
        assertThat(store.deletions(asset.id())).isEmpty();
        assertThat(store.find(asset.id())).isPresent();
        assertThat(Files.readAllBytes(DIRECTORY.resolve(asset.id()+".webp"))).isEqualTo(red);
    }

    @Test void failedInvalidationRetriesTheSameRequestWithoutDeletingTheS3ObjectAgain() throws Exception {
        var id=hash(red);
        var location=new StorageLocation("S3","test-media-bucket","images/"+id+".webp");
        tx.executeWithoutResult(status -> store.queueDeletion(new MediaStore.Deletion(id,location),red.length,Clock.systemUTC().instant().minusSeconds(1)));
        var token=store.deletions(id).getFirst().token();
        var storage=mock(BinaryStorage.class);
        var client=mock(CloudFrontClient.class);
        @SuppressWarnings("unchecked") var provider=(ObjectProvider<CloudFrontClient>)mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(client);
        var requests=new ArrayList<CreateInvalidationRequest>();
        doAnswer(call -> {
            Consumer<CreateInvalidationRequest.Builder> build=call.getArgument(0);
            var builder=CreateInvalidationRequest.builder();
            build.accept(builder);
            requests.add(builder.build());
            if (requests.size()==1) throw CloudFrontException.builder().statusCode(503).build();
            return null;
        }).when(client).createInvalidation(org.mockito.ArgumentMatchers.<Consumer<CreateInvalidationRequest.Builder>>any());
        var worker=new UnusedMediaCleanup(store,storage,new MediaCacheInvalidation(provider,"E1234"));

        tx.executeWithoutResult(status -> worker.removeIfUnreferenced(id));
        assertThat(store.deletions(id)).singleElement().satisfies(pending -> {
            assertThat(pending.attempts()).isEqualTo(1);
            assertThat(pending.objectDeleted()).isTrue();
        });
        jdbc.update("UPDATE media_pending_deletion SET next_attempt_at=CURRENT_TIMESTAMP WHERE asset_id=?",id);
        tx.executeWithoutResult(status -> worker.removeIfUnreferenced(id));

        assertThat(store.deletions(id)).isEmpty();
        verify(storage,times(1)).delete(location);
        assertThat(requests).hasSize(2).allSatisfy(request -> {
            assertThat(request.distributionId()).isEqualTo("E1234");
            assertThat(request.invalidationBatch().callerReference()).isEqualTo("image-delete-"+token);
            assertThat(request.invalidationBatch().paths().items()).containsExactly("/images/"+id+".webp*");
        });
    }

    @Test void reuploadRestoresAnExternallyDeletedS3ImageWithoutCreatingADuplicate() throws Exception {
        var client=mock(S3Client.class);
        var storage=new S3BinaryStorage(client,new S3Settings("test-media-bucket","ap-south-1","images/","https://media.example.test"));
        var media=new MediaService(store,storage,usage,Clock.systemUTC(),baseline+red.length,cleanup);
        var present=new AtomicBoolean();
        var writes=new ArrayList<PutObjectRequest>();
        when(client.putObject(any(PutObjectRequest.class),any(RequestBody.class))).thenAnswer(call -> {
            if (!present.compareAndSet(false,true)) throw S3Exception.builder().statusCode(412).build();
            writes.add(call.getArgument(0));
            return null;
        });
        when(client.deleteObject(any(DeleteObjectRequest.class))).thenAnswer(call -> {
            present.set(false);
            return null;
        });
        var first=tx.execute(status -> media.upload("first.webp",red,1000,actor));
        tx.executeWithoutResult(status -> {
            store.lockQuota();
            store.eligibility(first.id(),first.version(),false);
        });
        storage.delete(storage.target(first.id()));

        var restored=tx.execute(status -> media.upload("restore.webp",red,1000,actor));
        var reused=tx.execute(status -> media.upload("reused.webp",red,1000,actor));

        assertThat(restored.id()).isEqualTo(first.id()).isEqualTo(reused.id());
        assertThat(store.usedBytes()).isEqualTo(baseline+red.length);
        assertThat(present.get()).isTrue();
        assertThat(writes).hasSize(2);
        assertThat(writes.getLast().key()).isEqualTo(writes.getFirst().key());
        assertThat(writes.getLast().ifNoneMatch()).isEqualTo("*");
        assertThat(writes.getLast().tagging()).isEqualTo("up24-retention=excluded");
    }
}
