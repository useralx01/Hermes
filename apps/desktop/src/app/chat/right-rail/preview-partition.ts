/** A persistent Chromium session owned by one Hermes profile. */
export function previewPartition(profile: string): string {
  const key = profile.trim() || 'default'

  return `persist:hermes-preview:${encodeURIComponent(key)}`
}
