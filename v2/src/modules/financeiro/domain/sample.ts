export interface Sample {
  readonly ownerId: string;
  readonly label: string;
}

export function sampleLabelForUser(sample: Sample | undefined, userId: string): string | undefined {
  return sample?.ownerId === userId ? sample.label : undefined;
}
