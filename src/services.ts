// The one place the app picks its implementations. The stand-ins in src/mocks/ are no
// longer bound here; they stay for tests that want fixed results.
import type { Services } from './contract';
import { draftDesign, editDesign } from './agent';
import { runChecks } from './checks';
import { proposeFixes } from './fixes';
import { diffDesigns, describeOperations, privacyRows } from './approval';

export const services: Services = {
  draftDesign,
  editDesign,
  runChecks,
  proposeFixes,
  diffDesigns,
  describeOperations,
  privacyRows,
};
