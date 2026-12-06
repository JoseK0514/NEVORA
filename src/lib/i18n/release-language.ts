/** Public build setting shared by the server-rendered portal and its client controls. */
export function englishOnlyRelease(): boolean {
  return process.env.NEXT_PUBLIC_NEVORA_ENGLISH_ONLY === 'true';
}
