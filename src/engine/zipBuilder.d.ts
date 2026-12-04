export interface ZipEntryInput {
  name: string;
  data: Blob | Uint8Array | ArrayBuffer | string;
}

export interface ZipArchiveEntry {
  name: string;
  flags: number;
  method: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  damaged?: boolean;
  truncated?: boolean;
  damageReason?: string;
}

export interface IncrementalZipWriter {
  addEntry(name: string, data: Blob | Uint8Array | ArrayBuffer | string): Promise<string>;
  finalize(): Blob;
}

export interface OpenedZipArchive {
  entries: ZipArchiveEntry[];
  damagedEntries: ZipArchiveEntry[];
  isDamaged: boolean;
  warnings: string[];
  getEntryArrayBuffer(entry: ZipArchiveEntry): Promise<ArrayBuffer>;
  getEntryBytes(entry: ZipArchiveEntry): Promise<Uint8Array>;
  getEntryBlob(entry: ZipArchiveEntry, mimeType?: string): Promise<Blob>;
  getEntryText(entry: ZipArchiveEntry): Promise<string>;
}

export interface VseZipBuilderApi {
  isSupported(): boolean;
  createZipBlob(entries: ZipEntryInput[]): Promise<Blob>;
  createIncrementalZipWriter(): IncrementalZipWriter;
  openZipFile(zipBlob: Blob, options?: { tolerant?: boolean }): Promise<OpenedZipArchive>;
}

declare global {
  interface Window {
    VseZipBuilder: VseZipBuilderApi;
  }
}

export {};
