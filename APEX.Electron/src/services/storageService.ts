import { getSupabase, getCurrentEndpoint, SUPABASE_CONFIGS } from './supabase';

export const BUCKETS = {
  USER: 'apex-user',
  PROJECT: 'apex-project',
  TASK_CHAT: 'apex-task-chat',
  TASK_FILE: 'apex-task-file',
  MESSAGE: 'apex-message',
} as const;

export type BucketName = (typeof BUCKETS)[keyof typeof BUCKETS];

export const storageService = {
  getPublicUrl(bucket: BucketName, storagePath: string): string {
    const supabase = getSupabase();
    const cleanPath = storagePath.replace(/^\/+/, '');
    const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
    return data.publicUrl;
  },

  async uploadFile(
    bucket: BucketName,
    storagePath: string,
    file: File | Blob,
    onProgress?: (pct: number) => void
  ): Promise<string> {
    const supabase = getSupabase();
    const cleanPath = storagePath.replace(/^\/+/, '');

    if (onProgress && typeof XMLHttpRequest !== 'undefined') {
      const cfg = SUPABASE_CONFIGS[getCurrentEndpoint()];
      const { data: sessionData } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      const token = sessionData?.session?.access_token || cfg.key;
      const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
      const url = `${cfg.url}/storage/v1/object/${bucket}/${encodedPath}`;

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url, true);
        xhr.setRequestHeader('apikey', cfg.key);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('x-upsert', 'true');
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress(100);
            resolve();
          } else {
            let msg = `HTTP ${xhr.status}`;
            try {
              const body = JSON.parse(xhr.responseText);
              msg = body?.message || body?.error || msg;
            } catch {
              if (xhr.responseText) msg = xhr.responseText.slice(0, 140);
            }
            reject(new Error(msg));
          }
        };
        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.onabort = () => reject(new Error('Upload cancelled'));
        xhr.timeout = 300000;
        xhr.ontimeout = () => reject(new Error('Upload timed out'));
        xhr.send(file);
      });
      return this.getPublicUrl(bucket, cleanPath);
    }

    const { error } = await supabase.storage.from(bucket).upload(cleanPath, file, {
      upsert: true,
      contentType: file.type || 'application/octet-stream',
    });

    if (error) {
      console.error(`[storageService] Upload failed (${bucket}/${cleanPath}):`, error);
      throw error;
    }

    return this.getPublicUrl(bucket, cleanPath);
  },

  async deleteFile(bucket: BucketName, storagePath: string): Promise<void> {
    const supabase = getSupabase();
    const cleanPath = storagePath.replace(/^\/+/, '');
    const { error } = await supabase.storage.from(bucket).remove([cleanPath]);
    if (error) {
      console.error(`[storageService] Delete failed (${bucket}/${cleanPath}):`, error);
    }
  },
};
