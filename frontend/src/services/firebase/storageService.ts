import { ref, uploadBytes, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { storage, isFirebaseConfigured } from "./firebaseClient";

export interface UploadedFileResult {
  success: boolean;
  bucket: string;
  path: string;
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  error?: string;
}

const sanitizeFileName = (name: string) =>
  name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_{2,}/g, "_");

export const storageService = {
  async getSignedStorageUrl(
    bucket: string,
    storagePath: string,
    _expiresInSeconds = 3600,
    _downloadFileName?: string,
  ): Promise<string | null> {
    if (!isFirebaseConfigured || !storagePath) return null;
    try {
      const normalized = storagePath.startsWith(`${bucket}/`)
        ? storagePath
        : `${bucket}/${storagePath}`;
      return await getDownloadURL(ref(storage, normalized));
    } catch {
      return null;
    }
  },

  async uploadSaturdaySpecialFile(
    file: File,
    sessionFolder = "sessions",
  ): Promise<UploadedFileResult> {
    const safeName = sanitizeFileName(file.name);
    const relativePath = `${sessionFolder}/${Date.now()}_${safeName}`;
    const bucket = "saturday-special-materials";
    const fullPath = `${bucket}/${relativePath}`;

    if (!isFirebaseConfigured) {
      return {
        success: true,
        bucket,
        path: relativePath,
        url: URL.createObjectURL(file),
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      };
    }

    try {
      const storageRef = ref(storage, fullPath);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "application/octet-stream",
      });
      const url = await getDownloadURL(storageRef);

      return {
        success: true,
        bucket,
        path: relativePath,
        url,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      };
    } catch (err: any) {
      return {
        success: false,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        error: err?.message || "Failed to upload Saturday Special file.",
      };
    }
  },

  async uploadHomepageAssetFile(
    file: File,
    folder = "payment-qr",
  ): Promise<UploadedFileResult> {
    const safeName = sanitizeFileName(file.name);
    const relativePath = `${folder}/${Date.now()}_${safeName}`;
    const bucket = "skillnova-forms-assets";
    const fullPath = `${bucket}/${relativePath}`;

    if (!isFirebaseConfigured) {
      return {
        success: true,
        bucket,
        path: relativePath,
        url: URL.createObjectURL(file),
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    }

    try {
      const storageRef = ref(storage, fullPath);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "image/png",
      });
      const url = await getDownloadURL(storageRef);

      return {
        success: true,
        bucket,
        path: relativePath,
        url,
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    } catch (err: any) {
      return {
        success: false,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
        error: err?.message || "Failed to upload homepage asset.",
      };
    }
  },

  async uploadPaymentScreenshotFile(
    file: File,
    onProgress?: (percent: number) => void,
  ): Promise<UploadedFileResult> {
    const safeName = sanitizeFileName(file.name);
    const uniquePrefix =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    const relativePath = `access-requests/${Date.now()}_${uniquePrefix}_${safeName}`;
    const bucket = "skillnova-form-submissions";
    const fullPath = `${bucket}/${relativePath}`;

    if (!isFirebaseConfigured) {
      onProgress?.(100);
      return {
        success: true,
        bucket,
        path: relativePath,
        url: URL.createObjectURL(file),
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    }

    try {
      const storageRef = ref(storage, fullPath);
      await new Promise<void>((resolve, reject) => {
        const task = uploadBytesResumable(storageRef, file, {
          contentType: file.type || "image/png",
        });
        task.on(
          "state_changed",
          (snapshot) => {
            if (snapshot.totalBytes > 0) {
              const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
              onProgress?.(pct);
            }
          },
          (err) => reject(err),
          () => resolve(),
        );
      });

      return {
        success: true,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    } catch (err: any) {
      const code = err?.code ? ` (${err.code})` : "";
      const serverHint =
        err?.code === "storage/unknown"
          ? " — verify Firebase Storage is enabled in Firebase Console, storage.rules are deployed, and CORS allows this origin."
          : "";
      return {
        success: false,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
        error: `${err?.message || "Failed to upload payment screenshot."}${code}${serverHint}`,
      };
    }
  },

  async uploadDiscussionImage(file: File): Promise<UploadedFileResult> {
    const safeName = sanitizeFileName(file.name);
    const relativePath = `images/${Date.now()}_${safeName}`;
    const bucket = "discussion-attachments";
    const fullPath = `${bucket}/${relativePath}`;

    if (!isFirebaseConfigured) {
      return {
        success: true,
        bucket,
        path: relativePath,
        url: URL.createObjectURL(file),
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    }

    try {
      const storageRef = ref(storage, fullPath);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "image/png",
      });
      const url = await getDownloadURL(storageRef);

      return {
        success: true,
        bucket,
        path: relativePath,
        url,
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
      };
    } catch (err: any) {
      return {
        success: false,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "image/png",
        sizeBytes: file.size,
        error: err?.message || "Failed to upload discussion image.",
      };
    }
  },

  async deleteStorageObject(bucket: string, storagePath: string): Promise<void> {
    if (!isFirebaseConfigured || !storagePath) return;
    try {
      const normalized = storagePath.startsWith(`${bucket}/`)
        ? storagePath
        : `${bucket}/${storagePath}`;
      await deleteObject(ref(storage, normalized));
    } catch {
      // Ignore missing object cleanup errors
    }
  },

  async uploadLearningResource(
    file: File,
    subFolder = "materials",
  ): Promise<UploadedFileResult> {
    const safeName = sanitizeFileName(file.name);
    const relativePath = `${subFolder}/${Date.now()}_${safeName}`;
    const bucket = "course-materials";
    const fullPath = `${bucket}/${relativePath}`;

    if (!isFirebaseConfigured) {
      return {
        success: true,
        bucket,
        path: relativePath,
        url: URL.createObjectURL(file),
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      };
    }

    try {
      const storageRef = ref(storage, fullPath);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "application/octet-stream",
      });
      const url = await getDownloadURL(storageRef);

      return {
        success: true,
        bucket,
        path: relativePath,
        url,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      };
    } catch (err: any) {
      return {
        success: false,
        bucket,
        path: relativePath,
        url: "",
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        error: err?.message || "Failed to upload learning resource.",
      };
    }
  },

  async uploadCourseThumbnail(file: File): Promise<string> {
    if (!isFirebaseConfigured) {
      return URL.createObjectURL(file);
    }
    const safeName = sanitizeFileName(file.name);
    const storageRef = ref(storage, `course-roadmaps/course_${Date.now()}_${safeName}`);
    await uploadBytes(storageRef, file, {
      contentType: file.type || "image/png",
    });
    return getDownloadURL(storageRef);
  },

  async uploadUserAvatar(
    file: File,
    userId: string,
  ): Promise<{ success: boolean; url?: string; error?: string }> {
    if (!isFirebaseConfigured) {
      return { success: true, url: URL.createObjectURL(file) };
    }
    try {
      const ext = file.name.split(".").pop() || "png";
      const storageRef = ref(storage, `user-avatars/${userId}.${ext}`);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "image/png",
      });
      const url = await getDownloadURL(storageRef);
      return { success: true, url };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to upload avatar." };
    }
  },

  async uploadProjectImage(
    file: File,
  ): Promise<{ success: boolean; url?: string; error?: string }> {
    const toDataUrl = (f: File) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve((reader.result as string) || "");
        reader.onerror = () => resolve(URL.createObjectURL(f));
        reader.readAsDataURL(f);
      });

    if (!isFirebaseConfigured) {
      return { success: true, url: await toDataUrl(file) };
    }

    try {
      const safeName = sanitizeFileName(file.name);
      const storageRef = ref(storage, `project-showcase/project_${Date.now()}_${safeName}`);
      await uploadBytes(storageRef, file, {
        contentType: file.type || "image/png",
      });
      const url = await getDownloadURL(storageRef);
      return { success: true, url };
    } catch {
      return { success: true, url: await toDataUrl(file) };
    }
  },
};
