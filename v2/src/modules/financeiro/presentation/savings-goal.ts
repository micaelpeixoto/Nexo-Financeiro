// The monthly goal is the planned amount for the pillar. Savings still come from D70.
export function savingsGoal(goal: number | undefined, saved: number | undefined) {
  if (goal === undefined) return {status: 'unconfigured'} as const;
  if (goal === 0) return {status: 'zero'} as const;
  if (saved === undefined) return {status: 'unavailable'} as const;
  return {
    status: 'measurable',
    ratio: saved / goal,
    progress: Math.min(goal, Math.max(0, saved)),
    difference: BigInt(saved) - BigInt(goal),
  } as const;
}
