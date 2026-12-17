package com.up24.news.article.internal;

import com.up24.news.article.ArticleMediaUsage;
import com.up24.news.article.ArticleOperationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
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
                SELECT EXISTS(SELECT 1 FROM article_record WHERE image_hash=? OR video_asset_id=? OR video_url=?
                        OR image ~ ? OR video_url ~ ?)
                    OR EXISTS(SELECT 1 FROM article_revision WHERE snapshot->>'image'=? OR snapshot->>'video_url'=?
                        OR snapshot->>'image' ~ ? OR snapshot->>'video_url' ~ ?)
                    OR EXISTS(SELECT 1 FROM article_review_request WHERE state='PENDING'
                        AND (btrim(proposed_input->>'image')=? OR btrim(proposed_input->>'videoUrl')=?
                        OR btrim(proposed_input->>'image') ~ ? OR btrim(proposed_input->>'videoUrl') ~ ?))
                    OR EXISTS(SELECT 1 FROM publication_settings WHERE id=1
                        AND content->'authorProfiles' @> jsonb_build_array(jsonb_build_object('photo', CAST(? AS text))))
                """,Boolean.class,imageHash,videoId,url,alias,alias,url,url,alias,alias,url,url,alias,alias,path));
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
