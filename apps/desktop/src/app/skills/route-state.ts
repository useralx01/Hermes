export function requestedSkillFromHash(hash: string): string | null {
  return new URLSearchParams(hash.split('?')[1] ?? '').get('skill')
}
