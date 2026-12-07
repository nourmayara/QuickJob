import "server-only";

const enabled = (value: string | undefined) => value?.trim().toLowerCase() === "true";

export function ml1Enabled() {
  return enabled(process.env.ML1_ENABLED);
}

export function ml2Enabled() {
  return enabled(process.env.ML2_ENABLED);
}
