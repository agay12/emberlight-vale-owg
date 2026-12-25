// Emberlight Vale — shared tuning constants.
export const TILE = 32;              // pixels per world tile
export const MAP_W = 200;            // map width in tiles
export const MAP_H = 200;            // map height in tiles
export const VIEW_W = 1280;          // canvas width
export const VIEW_H = 720;           // canvas height

// Terrain biomes (also the tile palette index)
export const B = { DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, MEADOW: 4, FOREST: 5, PINE: 6, ROCK: 7, SNOW: 8 };

// Palette per biome: [base, shade(dark detail), light(detail)]
export const BIOME_COLORS = [
  ['#123a4e', '#0d2e40', '#16465c'], // deep water
  ['#2a6f8e', '#225c78', '#3a83a3'], // shallow water
  ['#d9c087', '#c4a96f', '#e6d2a0'], // sand
  ['#5d9e4f', '#4d8842', '#6fb25e'], // grass
  ['#77b45e', '#639e4e', '#8cc770'], // meadow
  ['#3f7a3c', '#336431', '#4d8f47'], // forest
  ['#2c5d3e', '#234c32', '#37704b'], // pine woods
  ['#8d8a86', '#75726e', '#a5a29d'], // rock
  ['#e9edf2', '#cfd7e0', '#f7fafc'], // snow
];

// Walk / drive speed cost per biome (multiplier on base speed). 0 = impassable.
export const WALK_COST = [0, 0.45, 0.9, 1.0, 1.05, 0.7, 0.75, 0.35, 0.6];
export const RIDE_COST = [0, 0, 1.25, 1.35, 1.4, 0.85, 0.8, 0.5, 0.9];

export const WALK_SPEED = 170;       // px/s on foot
export const RIDE_SPEED = 400;       // px/s on the ember strider

export const DAY_LENGTH = 150;       // seconds for a full day-night cycle
