export type SampleCategory = 'one-shot' | 'loop' | 'melody' | 'fx';

export interface DirectoryHandleLike {
  name: string;
  queryPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export interface GeneratedSample {
  id: string;
  prompt: string;
  enhancedPrompt: string;
  mode: SampleCategory;
  bpm: number;
  musicalKey: string;
  duration: string;
  filename: string;
  wavBlob: Blob;
  loop: boolean;
  variationLabel?: string;
  createdAt: number;
}
