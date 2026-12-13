// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck
import { Model } from "@nozbe/watermelondb";
import { field, text } from "@nozbe/watermelondb/decorators";

export class MagicEntry extends Model {
  static table = "magic_entries";

  @field("nodeKey") nodeKey!: string;
  @field("sourceType") sourceType!: string;
  @field("sourceId") sourceId!: string;
  @field("subjectKey") subjectKey!: string;
  @field("contentHash") contentHash!: string;
  @field("engine") engine!: string;
  @field("version") version!: number;
  @field("category") category!: string;
  @field("importance") importance!: number;
  @field("priority") priority!: number;
  @field("dueAt") dueAt?: number;
  @text("payload") payload!: string;
  @field("attempts") attempts!: number;
  @field("indexedAt") indexedAt!: number;
}

export class MagicEntity extends Model {
  static table = "magic_entities";

  @field("nodeKey") nodeKey!: string;
  @field("kind") kind!: string;
  @field("subjectKey") subjectKey!: string;
  @text("title") title!: string;
  @field("date") date?: number;
  @field("status") status!: string;
  @text("payload") payload!: string;
}

export class MagicLink extends Model {
  static table = "magic_links";

  @field("fromKey") fromKey!: string;
  @field("toKey") toKey!: string;
  @field("relation") relation!: string;
  @field("confidence") confidence!: number;
  @field("method") method!: string;
  @text("quote") quote?: string;
  @text("reason") reason?: string;
}

export class MagicOverride extends Model {
  static table = "magic_overrides";

  @field("nodeKey") nodeKey!: string;
  @field("property") property!: string;
  @text("value") value!: string;
  @field("createdAt") createdAt!: number;
}

export class MagicVector extends Model {
  static table = "magic_vectors";

  @field("nodeKey") nodeKey!: string;
  @field("contentHash") contentHash!: string;
  @text("vector") vector!: string;
  @field("dim") dim!: number;
}
