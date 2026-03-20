import type { OpenClawConfig } from '../config';
import type {
  DispatchTaskAssignmentRequest,
  DispatchTaskAssignmentResponse,
  OpenClawStatus,
  OperationsState,
} from '../../shared/types';

export interface OpenClawProviderContext {
  config: OpenClawConfig;
  state: OperationsState;
  now: string;
}

export interface OpenClawProvider {
  mode: OpenClawStatus['activeMode'];
  read(context: OpenClawProviderContext): Promise<OpenClawStatus>;
  dispatchTaskAssignment(
    context: OpenClawProviderContext,
    request: DispatchTaskAssignmentRequest,
  ): Promise<DispatchTaskAssignmentResponse>;
}
