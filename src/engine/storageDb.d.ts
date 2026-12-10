import type {
  AlbumRecord,
  LibraryFileTypeFilter,
  LibrarySortBy,
  PhotoFlag,
  PhotoRecord,
  PhotoTagItem,
  PresetRecord,
  SnapshotRecord,
} from '../types/editor';

export interface QueryPhotosOptions {
  albumId?: string | null;
  search?: string;
  sortBy?: LibrarySortBy;
  minRating?: number;
  flag?: 'all' | PhotoFlag;
  editedOnly?: boolean;
  fileType?: LibraryFileTypeFilter | string;
  tag?: string | null;
}

export interface QueryPhotosResult {
  photos: PhotoRecord[];
  totalCount: number;
}

export interface PhotoMetaPatch {
  rating?: number;
  flag?: PhotoFlag;
  albumIds?: string[];
  snapshots?: SnapshotRecord[];
  tags?: PhotoTagItem[];
  tagsScannedAt?: number;
  dateTaken?: number;
  cloudOnly?: boolean;
  updatedAt?: number;
}

export interface VseStorageDbApi {
  savePhoto(photo: Partial<PhotoRecord> & { id: string }): Promise<PhotoRecord>;
  updatePhotoMeta(id: string, patch: PhotoMetaPatch): Promise<PhotoRecord | null>;
  getPhoto(id: string): Promise<PhotoRecord | null>;
  getPhotoOriginalSize(id: string): Promise<number>;
  listOriginalIds(): Promise<Set<string>>;
  listPhotos(): Promise<PhotoRecord[]>;
  queryPhotos(options?: QueryPhotosOptions): Promise<QueryPhotosResult>;
  deletePhoto(id: string): Promise<void>;
  clearAllAutoTags(): Promise<number>;
  createAlbum(name: string, idOverride?: string, createdAtOverride?: number): Promise<AlbumRecord>;
  renameAlbum(id: string, newName: string): Promise<AlbumRecord | null>;
  deleteAlbum(albumId: string): Promise<void>;
  listAlbums(): Promise<AlbumRecord[]>;
  addPhotosToAlbums(photoIds: string[], albumIdsToAdd: string[]): Promise<number>;
  removePhotosFromAlbum(photoIds: string[], albumId: string): Promise<number>;
  savePreset(preset: PresetRecord): Promise<PresetRecord>;
  listPresets(): Promise<PresetRecord[]>;
  deletePreset(id: string): Promise<void>;
  clearAllData(): Promise<void>;
}

declare global {
  interface Window {
    VseStorageDb: VseStorageDbApi;
  }
}

export {};
