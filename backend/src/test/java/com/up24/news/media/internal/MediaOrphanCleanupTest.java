package com.up24.news.media.internal;

import com.up24.news.article.ArticleDesk;
import com.up24.news.article.ArticleLifecycle;
import com.up24.news.article.ArticleMediaUsage;
import com.up24.news.article.ArticleOperationException;
import com.up24.news.article.ArticleView.GalleryItem;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;
import software.amazon.awssdk.services.cloudfront.model.CloudFrontException;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

@SpringBootTest(properties={"up24.media.storage=local","up24.media.cleanup.interval-ms=600000"})
@Transactional
class MediaOrphanCleanupTest {
    @Autowired private ArticleDesk desk;
    @Autowired private ArticleLifecycle lifecycle;
    @Autowired private ArticleMediaUsage usage;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private MediaStore media;
    @Autowired private VideoStore videoStore;
    @Autowired private VideoService videos;
    @Autowired private OrphanedArticleMedia orphans;
    @MockitoBean private S3VideoObjects cloud;
    @MockitoBean private MediaCacheInvalidation cache;

    private final UUID actor=UUID.randomUUID();

    @BeforeEach void actor() {
        jdbc.update("INSERT INTO identity_account(id,email,display_name,password_hash,role) VALUES (?,?,?,?,?)",
                actor,actor+"@orphans.test","Editor","{noop}unused","ADMIN");
    }

    @Test void trashKeepsAssetsAndPurgeQueuesImagesAndBothS3VideoObjects() throws Exception {
        String historic=image(), current=image(), proposed=image();
        var hosted=video("10 minutes");
        var draft=save(null,photo(historic),videoUrl(hosted));
        draft=save(draft,photo(current),videoUrl(hosted));
        pending(draft,photo(proposed),null);
        var trash=lifecycle.change(draft.id(),draft.version(),ArticleLifecycle.Action.TRASH,actor);
        for (var id : new String[]{historic,current,proposed}) {
            assertThat(media.find(id)).isPresent();
            assertThat(media.deletions(id)).isEmpty();
        }
        assertThat(videoStore.find(hosted).orElseThrow().view().state()).isEqualTo("READY");

        lifecycle.purge(trash.id(),trash.version(),actor);

        assertThat(desk.find(draft.id())).isEmpty();
        for (var id : new String[]{historic,current,proposed}) {
            assertThat(media.find(id)).isEmpty();
            assertThat(media.deletions(id)).hasSize(1);
        }
        var deleting=videoStore.find(hosted).orElseThrow();
        assertThat(deleting.view().state()).isEqualTo("DELETING");
        assertThat(jdbc.queryForObject("SELECT job_type FROM background_job WHERE id=?",String.class,deleting.jobId()))
                .isEqualTo(VideoService.DELETE);
        verifyNoInteractions(cloud,cache);

        String reference="video-delete-"+hosted;
        doThrow(CloudFrontException.builder().statusCode(503).build()).doNothing()
                .when(cache).invalidate(deleting.output(),reference);
        assertThatThrownBy(() -> videos.deleteObjects(hosted)).isInstanceOf(CloudFrontException.class);
        assertThat(videoStore.find(hosted).orElseThrow().view().error()).contains("pending");
        videos.deleteObjects(hosted);
        assertThat(videoStore.find(hosted)).isEmpty();
        var calls=inOrder(cloud,cache);
        for (int attempt=0;attempt<2;attempt++) {
            calls.verify(cloud).delete(deleting.source());
            calls.verify(cloud).delete(deleting.output());
            calls.verify(cache).invalidate(deleting.output(),reference);
        }
        calls.verifyNoMoreInteractions();
    }

    @Test void sweepProtectsSharedRevisionsPendingReviewsRetainedAndUnclassifiedMedia() {
        String current=image(), historic=image(), proposed=image(), kept=image(), unclassified=image(), unused=image();
        UUID sharedVideo=video("10 minutes"), activeReservation=video("-10 minutes");
        var draft=save(null,photo(current),videoUrl(sharedVideo));
        draft=save(draft,photo(historic),videoUrl(sharedVideo));
        draft=save(draft,photo(proposed),videoUrl(activeReservation));
        draft=save(draft,photo(kept),null);
        save(null,photo(current),null);
        var revisionOwner=save(null,photo(historic),videoUrl(sharedVideo));
        var reviewOwner=save(revisionOwner,null,null);
        pending(reviewOwner," https://up24network.com"+photo(proposed)+"?source=legacy ",null);
        media.keepInLibrary(kept);
        jdbc.update("UPDATE media_asset SET orphan_cleanup_after=CURRENT_TIMESTAMP WHERE id=?",unused);

        var trash=lifecycle.change(draft.id(),draft.version(),ArticleLifecycle.Action.TRASH,actor);
        lifecycle.purge(trash.id(),trash.version(),actor);
        orphans.sweep();

        for (var id : new String[]{current,historic,proposed,kept,unclassified}) {
            assertThat(media.find(id)).isPresent();
            assertThat(media.deletions(id)).isEmpty();
        }
        assertThat(media.find(unused)).isEmpty();
        assertThat(media.deletions(unused)).hasSize(1);
        assertThat(videoStore.find(sharedVideo).orElseThrow().view().state()).isEqualTo("READY");
        assertThat(videoStore.find(activeReservation).orElseThrow().view().state()).isEqualTo("READY");
    }

    @Test void galleryAssetsSurviveEditsAndRestoresAndAreReleasedOnlyWhenUnreferenced() {
        String shared = image();
        var video = video("10 minutes");
        var gallery = List.of(new GalleryItem(videoUrl(video), "Interview"), new GalleryItem(photo(shared), "Reporter"));
        var draft = save(null, null, null, gallery);
        assertThat(draft.article().gallery()).isEqualTo(gallery);
        assertThat(usage.inUse(videoUrl(video))).isTrue();
        var edit = save(draft, null, null, List.of());
        assertThat(edit.article().gallery()).isEmpty();
        assertThat(usage.inUse(photo(shared))).isTrue();
        assertThat(usage.inUse(videoUrl(video))).isTrue();
        var restored = lifecycle.restoreRevision(draft.id(), draft.version(), edit.version(), actor);
        assertThat(restored.article().gallery()).isEqualTo(gallery);
        save(null, null, null, List.of(gallery.getLast()));
        var trash = lifecycle.change(restored.id(), restored.version(), ArticleLifecycle.Action.TRASH, actor);
        lifecycle.purge(trash.id(), trash.version(), actor);
        assertThat(media.find(shared)).isPresent();
        assertThat(videoStore.find(video).orElseThrow().view().state()).isEqualTo("DELETING");
    }

    @Test void missingPhotosAndUnfinishedVideosCannotBeAttached() {
        var clip = video("10 minutes");
        jdbc.update("UPDATE video_asset SET state='PROCESSING' WHERE id=?", clip);
        for (String url : List.of(photo(hex() + hex()), videoUrl(clip))) {
            assertThatThrownBy(() -> save(null, null, null, List.of(new GalleryItem(url, ""))))
                    .isInstanceOf(ArticleOperationException.class);
        }
    }

    private String image() {
        var id=hex()+hex();
        jdbc.update("""
                INSERT INTO media_asset(id,original_name,bytes,original_bytes,width,height,object_key)
                VALUES (?,'fixture.webp',3,3,1,1,?)
                """,id,id+".webp");
        return id;
    }

    private UUID video(String expiredBy) {
        var id=UUID.randomUUID();
        var checksum=hex()+hex();
        jdbc.update("""
                INSERT INTO video_asset(id,original_name,original_bytes,reserved_bytes,stored_bytes,storage_backend,
                    storage_bucket,source_key,output_key,checksum,state,duration_seconds,upload_expires_at)
                VALUES (?,'fixture.mp4',1000,1800,800,'S3','test-media-bucket',?,?,?,'READY',5,CURRENT_TIMESTAMP-?::interval)
                """,id,"up24/private/videos/"+id+".mp4","up24/published/videos/"+id+"/"+checksum+".mp4",checksum,expiredBy);
        return id;
    }

    private ArticleDesk.Managed save(ArticleDesk.Managed previous,String image,String video) {
        return save(previous, image, video, null);
    }

    private ArticleDesk.Managed save(ArticleDesk.Managed previous,String image,String video,List<GalleryItem> gallery) {
        var input=new ArticleDesk.Input("Media report",previous==null?"media-"+UUID.randomUUID():previous.article().slug(),
                "A media report summary.","India","Lucknow",image,"A photograph",video,null,"A complete paragraph for the report.",
                previous==null?null:previous.version(),"Source notes.","uttar-pradesh",null,null,null,null,null,null,gallery);
        return desk.save(previous==null?null:previous.id(),input,actor,"Editor");
    }

    private void pending(ArticleDesk.Managed article,String image,String video) {
        jdbc.update("""
                INSERT INTO article_review_request(id,article_id,article_version,kind,title,submitter_id,submitted_by,
                    proposed_input,change_summary,verification_notes,review_day)
                VALUES (?,?,?,'UPDATE','Report review',?,'Editor',jsonb_build_object('image',?::text,'videoUrl',?::text),
                    'The selected photographs were updated.',
                    'The newsroom verified the changes against the original material.',CURRENT_DATE)
                """,UUID.randomUUID(),article.id(),article.version(),actor,image,video);
    }

    private static String photo(String id) { return "/media/"+id+".webp"; }
    private static String videoUrl(UUID id) { return "/media/videos/"+id+".mp4"; }
    private static String hex() { return UUID.randomUUID().toString().replace("-",""); }
}
