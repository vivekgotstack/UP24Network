export type WorkflowPolicy = {
  accountId: string;
  requireDateline: boolean;
  requireSources: boolean;
  requireMedia: boolean;
  requireEditorialContext: boolean;
  requireEnglishTranslation: boolean;
  requireTopicTags: boolean;
  requireMediaCredit: boolean;
  autofill: boolean;
  defaultCategory: string;
  defaultCity: string;
  version: number;
};

export const defaultWorkflow: WorkflowPolicy = {
  accountId: '',
  requireDateline: true,
  requireSources: true,
  requireMedia: true,
  requireEditorialContext: true,
  requireEnglishTranslation: false,
  requireTopicTags: true,
  requireMediaCredit: true,
  autofill: true,
  defaultCategory: 'Uttar Pradesh',
  defaultCity: '',
  version: 0,
};
