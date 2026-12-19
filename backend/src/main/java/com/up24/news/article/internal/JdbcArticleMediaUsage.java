package com.up24.news.article.internal;

import com.up24.news.article.ArticleMediaUsage;
import com.up24.news.article.ArticleOperationException;
import com.up24.news.article.ArticleView;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SqlArrayValue;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.UUID;

@Service
class JdbcArticleMediaUsage implements ArticleMediaUsage {
    private final JdbcTemplate jdbc;
    JdbcArticleMediaUsage(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    @Override public boolean inUse(String url) {
        var path=ArticleMediaUsage.managedPath(url);
        String imageHash=path!=null && path.endsWith(".webp")?path.substring(7,71):null;
        UUID videoId=path!=null && path.endsWith(".mp4")?UUID.fromString(path.substring(14,50)):null;
        String alias=path==null?null:"^("+SITE_ORIGIN_PATTERN+")?"+path.replace(".","\\.")+"([?#].*)?$";
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                WITH target AS (SELECT jsonb_build_array(jsonb_build_object('url', CAST(? AS text))) AS item)
                SELECT EXISTS(SELECT 1 FROM article_record WHERE image_hash=? OR video_asset_id=? OR video_url=?
                        OR image ~ ? OR video_url ~ ? OR gallery @> target.item)
                    OR EXISTS(SELECT 1 FROM article_revision WHERE snapshot->>'image'=? OR snapshot->>'video_url'=?
                        OR snapshot->>'image' ~ ? OR snapshot->>'video_url' ~ ? OR snapshot->'gallery' @> target.item)
                    OR EXISTS(SELECT 1 FROM article_review_request WHERE state='PENDING'
                        AND (btrim(proposed_input->>'image')=? OR btrim(proposed_input->>'videoUrl')=?
                        OR btrim(proposed_input->>'image') ~ ? OR btrim(proposed_input->>'videoUrl') ~ ?
                        OR proposed_input->'gallery' @> target.item))
                    OR EXISTS(SELECT 1 FROM publication_settings WHERE id=1
                        AND content->'authorProfiles' @> jsonb_build_array(jsonb_build_object('photo', CAST(? AS text))))
                FROM target
                """,Boolean.class,path,imageHash,videoId,url,alias,alias,url,url,alias,alias,url,url,alias,alias,path));
    }

    // Hold referenced rows until the article or pending review is visible to cleanup.
    static void lockGallery(JdbcTemplate jdbc, List<ArticleView.GalleryItem> items) {
        if (items == null || items.isEmpty()) return;
        var photos = items.stream().map(ArticleView.GalleryItem::url).filter(url -> url.endsWith(".webp"))
                .map(url -> url.substring(7, 71)).toArray();
        var videos = items.stream().map(ArticleView.GalleryItem::url).filter(url -> url.endsWith(".mp4"))
                .map(url -> UUID.fromString(url.substring(14, 50))).toArray();
        if (photos.length > 0 && jdbc.queryForList(
                "SELECT id FROM media_asset WHERE id=ANY(?) ORDER BY id FOR KEY SHARE",
                String.class, new SqlArrayValue("varchar", photos)).size() != photos.length) throw missingMedia();
        if (videos.length > 0 && jdbc.queryForList(
                "SELECT id FROM video_asset WHERE id=ANY(?) AND state='READY' ORDER BY id FOR SHARE",
                UUID.class, new SqlArrayValue("uuid", videos)).size() != videos.length) throw missingMedia();
    }

    static void lockForReview(JdbcTemplate jdbc,String image,String video) {
        // The review stores JSON rather than foreign keys. Protect its assets
        // until the pending row is visible to the deletion transaction.
        var imagePath=ArticleMediaUsage.managedPath(image);
        var videoPath=ArticleMediaUsage.managedPath(video);
        if (imagePath!=null && imagePath.endsWith(".webp") && jdbc.query("SELECT id FROM media_asset WHERE id=? FOR KEY SHARE",
                (row,index) -> row.getString(1),imagePath.substring(7,71)).isEmpty())
            throw missingMedia();
        if (videoPath!=null && videoPath.endsWith(".mp4") && jdbc.query("SELECT id FROM video_asset WHERE id=? AND state='READY' FOR SHARE",
                (row,index) -> row.getObject(1,UUID.class),UUID.fromString(videoPath.substring(14,50))).isEmpty())
            throw missingMedia();
    }

    private static ArticleOperationException missingMedia() {
        return new ArticleOperationException(ArticleOperationException.Reason.CONFLICT,
                "The selected media is no longer available. Choose an available image or video before submitting.");
    }
}
