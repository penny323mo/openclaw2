import type { OpenClawConfig } from '../config';
import type { OpenClawStatus, OperationsState } from '../../shared/types';
import { MockOpenClawProvider } from '../openclaw/providers/mock';

export class MockOpenClawAdapter {
  private readonly provider = new MockOpenClawProvider();

  constructor(private readonly config: OpenClawConfig) {}

  async getStatus(state: OperationsState): Promise<OpenClawStatus> {
    return this.provider.read({
      config: this.config,
      state,
      now: new Date().toISOString(),
    });
  }
}
