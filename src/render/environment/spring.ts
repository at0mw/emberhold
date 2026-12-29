/** What spring looks like, shared by the ground and the grass that stands on it. Needs FIELDS_GLSL. */
export const SPRING_GLSL = /* glsl */ `
  /** Moss in the hollows, meadow on the rises, straw where the sun has been longest. */
  vec3 turf(vec2 p) {
    float broad = texture2D(uNoise, p / 43.0).r, patchy = texture2D(uNoise, p / 11.0).g;
    vec3 c = mix(vec3(0.05, 0.095, 0.03), vec3(0.12, 0.2, 0.05), smoothstep(0.32, 0.62, broad * 0.6 + patchy * 0.4));
    return mix(c, vec3(0.26, 0.29, 0.085), smoothstep(0.5, 0.78, patchy * 0.65 + texture2D(uNoise, p / 71.0).b * 0.45) * 0.75);
  }
  /** Flowers grow in drifts: 0 none .. 1 thick with them. */
  float bloomAt(vec2 p) { return smoothstep(0.47, 0.66, texture2D(uNoise, p / 37.0).g * 0.62 + texture2D(uNoise, p / 9.0).r * 0.38); }
  /** Each drift is mostly of one kind. */
  vec3 petal(vec2 p, float seed) {
    float kind = texture2D(uNoise, p / 59.0 + 0.3).r + (seed - 0.5) * 0.24;
    vec3 c = kind < 0.44 ? vec3(0.5, 0.36, 0.86) : kind < 0.51 ? vec3(0.92, 0.9, 0.82) : kind < 0.58 ? vec3(0.95, 0.72, 0.14) : vec3(0.92, 0.42, 0.52);
    return c * (0.8 + 0.35 * fract(seed * 17.0));
  }
  /**
   * How much of a melt stream runs here. They all run the same way down the land, bent by it but never enough to turn
   * back on themselves, swell where the snow is going and taper out to nothing between.
   */
  float streamAt(vec2 p, float spring) {
    if (spring < 0.12) return 0.0;
    float bend = (texture2D(uNoise, p / 173.0).r - 0.5) * 34.0 + (texture2D(uNoise, p / 61.0).g - 0.5) * 7.0;
    float across = p.x * 0.78 - p.y * 0.62 + bend, line = abs(fract(across / 27.0) - 0.5) * 27.0;
    // Each its own, so that no two begin or end side by side.
    float along = p.x * 0.62 + p.y * 0.78, swell = texture2D(uNoise, vec2(along / 260.0, floor(across / 27.0) * 0.37)).b;
    float width = smoothstep(0.38, 0.64, swell) * smoothstep(0.12, 0.4, spring) * (0.5 + 0.6 * smoothstep(1.0, 0.5, spring));
    return width < 0.03 ? 0.0 : smoothstep(width, width * 0.55, line);
  }
`;
