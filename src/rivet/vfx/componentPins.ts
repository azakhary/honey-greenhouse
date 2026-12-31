// These approvals ship with the game, independently of the artist-editable project and its manifest.
// Review the source and update its digest here whenever behavior changes. Never generate this list on export.
const pins = new Map<string, string>([
  ["components/knock.mjs", "277d34f04645af7472631e788d9ef300dd622fa22da96069118a9828b5b975b8"],
  ["components/sunwheel.mjs", "94205cbdff11546cdec16cd2c8a5ed3970e879289e96159cbdcacbbbf7784ba8"],
]);

export function assertComponentApproval(path: string, sha256: string | undefined): void {
  if (!sha256 || pins.get(path) !== sha256) {
    throw Error(`Unapproved NixieFX component ${path} (${sha256 ?? "missing SHA-256"}). Review it before updating src/vfx/componentPins.ts.`);
  }
}
