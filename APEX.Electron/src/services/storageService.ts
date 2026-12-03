import { getSupabase } from './supabase';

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

  async uploadFile(bucket: BucketName, storagePath: string, file: File | Blob): Promise<string> {
    const supabase = getSupabase();
    const cleanPath = storagePath.replace(/^\/+/, '');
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
