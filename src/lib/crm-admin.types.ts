export type RecycleKind = "client" | "assignment" | "file";
export type VersionLabel = "draft" | "revision" | "final";
export interface RecycleEntry {
  kind: RecycleKind;
  entity_id: string;
  label: string;
  parent_id: string | null;
  deleted_by_name: string;
  deleted_at: string;
  expires_at: string;
}
export interface ActivityEntry {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_name: string;
  entity_type: string;
  entity_id: string;
  action: string;
  label: string;
  before_values: Record<string, string | number | boolean | null>;
  after_values: Record<string, string | number | boolean | null>;
}
