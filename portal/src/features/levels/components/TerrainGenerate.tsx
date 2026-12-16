"use client";

import {
  applySkeleton,
  CELL_MAX,
  CELL_MIN,
  type SkeletonAlgorithm,
  type SkeletonOptions,
} from "../skeleton";
import type { LevelFile } from "../types";
import { NumberField, Row, button, select } from "./fields";

/** Cave or rooms skeleton. One undo step in the caller. */
export function TerrainGenerate({
  skeleton,
  onSkeleton,
  terrainLocked,
  onGenerate,
}: {
  skeleton: SkeletonOptions;
  onSkeleton: (next: SkeletonOptions) => void;
  terrainLocked: boolean;
  onGenerate: () => void;
}) {
  return (
    <>
      <Row label="Algorithm">
        <select
          className={select}
          value={skeleton.algorithm}
          aria-label="Skeleton algorithm"
          onChange={(e) => onSkeleton({ ...skeleton, algorithm: e.target.value as SkeletonAlgorithm })}
        >
          <option value="cave">cave</option>
          <option value="rooms">rooms</option>
        </select>
      </Row>
      <NumberField
        label="Seed"
        value={skeleton.seed}
        onCommit={(n) => onSkeleton({ ...skeleton, seed: Math.trunc(n) })}
      />
      <button
        type="button"
        className={button}
        title="Pick a new seed"
        onClick={() => onSkeleton({ ...skeleton, seed: Math.floor(Math.random() * 100000) })}
      >
        Random seed
      </button>
      <NumberField
        label="Cell size"
        value={skeleton.cell}
        onCommit={(n) => onSkeleton({ ...skeleton, cell: Math.min(CELL_MAX, Math.max(CELL_MIN, n)) })}
      />
      <button
        type="button"
        className={button}
        disabled={terrainLocked}
        title={
          terrainLocked
            ? "Unlock the terrain layer to generate"
            : "Replace the terrain with a generated skeleton (one undo step)"
        }
        onClick={onGenerate}
      >
        Generate terrain
      </button>
    </>
  );
}

/** Confirm, then replace the level's terrain. Returns the next level, or null when cancelled. */
export function generatedTerrain(level: LevelFile, skeleton: SkeletonOptions): LevelFile | null {
  if (
    level.terrain.length > 0 &&
    !window.confirm(`Replace the ${level.terrain.length} terrain shape(s) with a generated skeleton?`)
  ) {
    return null;
  }
  return applySkeleton(level, skeleton);
}
