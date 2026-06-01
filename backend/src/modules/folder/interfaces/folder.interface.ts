export interface FolderItemSummary {
  id: string;
  type: string;
  originalText: string;
  meaning?: string | null;
  example?: string | null;
  ipa?: string | null;
  createdAt?: Date;
}
