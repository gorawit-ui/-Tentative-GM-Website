// FU-37, FU-88 — the settings of the build that stands for a deployed one in the e2e run. The names are the
// proposals of P7-INFRA-01; nothing real is reached: the browser only sees what specs/g02-hosting.spec.ts answers.
export const DEPLOYED = {
  port: 4175,
  domain: 'gm-dev.tdfb.co',
  projectId: 'tdfb-gm-dev',
  /** The shape of a Firebase web key; put together here so no scanner takes it for a real one. */
  apiKey: `AIza${'0'.repeat(35)}`,
} as const;
