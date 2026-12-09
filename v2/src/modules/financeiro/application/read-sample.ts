import {sampleLabelForUser, type Sample} from '../domain/sample.ts';

export interface UserContext {
  readonly userId: string;
  readonly generation?: number;
}

export interface SampleReader {
  findByUser(context: UserContext): Promise<Sample | undefined>;
}

type SampleResult = {readonly status: 'found'; readonly label: string}
  | {readonly status: 'not-found'};

export async function readSample(context: UserContext, reader: SampleReader): Promise<SampleResult> {
  const {userId} = context;
  const sample = await reader.findByUser(context);
  const label = sampleLabelForUser(sample, userId);

  return label === undefined ? {status: 'not-found'} : {status: 'found', label};
}
