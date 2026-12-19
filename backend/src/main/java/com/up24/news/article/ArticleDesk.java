package com.up24.news.article;

import com.up24.news.article.ArticleView.GalleryItem;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;

public interface ArticleDesk {
    String TRENDING_REELS = "Trending Reels";

    record EnglishInput(@Size(max=500) String title, @Size(max=2000) String summary,
                        @Size(max=100000) String body, @Size(max=500) String imageAlt) {}

    record Input(@NotBlank @Size(max=500) String title,@NotBlank @Size(max=500) String slug,
                 @NotBlank @Size(max=2000) String summary,@NotBlank @Size(max=100) String category,
                 @Size(max=100) String city,@Size(max=2000) String image,@Size(max=500) String imageAlt,
                 @Size(max=2000) String videoUrl,@Pattern(regexp="^$|^[A-Za-z0-9_-]{11}$") String youtubeId,
                 @NotNull @Size(max=100000) String body,@PositiveOrZero Long version,
                 @Size(max=10000) String sourceNotes,
                 @Size(max=80) @Pattern(regexp="^$|[a-z]+(?:-[a-z]+)*") String region,
                 @Size(max=100) String byline,
                 @Size(max=2048) String reelUrl,
                 @Valid EnglishInput english,
                 @Size(max=8) List<@NotBlank @Size(max=60) String> tags,
                 @Size(max=240) String mediaCredit, UUID creationId,
                 @Size(max=12) List<@NotNull GalleryItem> gallery) {
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region,
                     String byline,String reelUrl,EnglishInput english,List<String> tags,String mediaCredit,UUID creationId) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,
                    region,byline,reelUrl,english,tags,mediaCredit,creationId,null);
        }
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region,
                     String byline,String reelUrl,EnglishInput english,List<String> tags,String mediaCredit) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,
                    region,byline,reelUrl,english,tags,mediaCredit,null);
        }
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region,
                     String byline,String reelUrl,EnglishInput english) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,
                    region,byline,reelUrl,english,null,null);
        }
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region,
                     String byline,String reelUrl) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,region,byline,reelUrl,null);
        }
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region,String byline) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,region,byline,null);
        }
        public Input(String title,String slug,String summary,String category,String city,String image,String imageAlt,
                     String videoUrl,String youtubeId,String body,Long version,String sourceNotes,String region) {
            this(title,slug,summary,category,city,image,imageAlt,videoUrl,youtubeId,body,version,sourceNotes,region,null);
        }
    }
    record Managed(UUID id, UUID authorId, String status, boolean manualOverride, long version, ArticleView article,
                   String sourceNotes, String region, int editionNumber, UUID continuationRootId) {
        public Managed(UUID id, UUID authorId, String status, boolean manualOverride, long version, ArticleView article,
                       String sourceNotes, String region) {
            this(id, authorId, status, manualOverride, version, article, sourceNotes, region,
                    article.editionNumber(), article.continuationRootId());
        }
    }
    record Imported(String upstreamKey,String slug,String title,String summary,String category,String city,
                    String image,String imageAlt,String videoUrl,String youtubeId,List<String> paragraphs,
                    Instant publishedAt,boolean breaking,String sourceUrl,String region) {}
    List<Managed> list(UUID authorId);
    Optional<Managed> find(UUID id);
    Managed save(UUID id,Input input,UUID actor,String author);
    Managed publish(UUID id,long version,boolean published,boolean breaking);
    default Managed publish(UUID id,long version,boolean published,boolean breaking,UUID actor) {
        return publish(id,version,published,breaking);
    }
    List<ArticleView> published();
    ArticlePage browse(ArticleQuery query);
    Optional<ArticleView> findPublished(String slug);
    Optional<String> publishedSlug(UUID id);
    boolean importPublished(Imported article);
}
