import { Provider } from '@angular/core';
import { of } from 'rxjs';
import { RowAuditService } from './row-audit.service';

/** For specs of pages that show the history badge but do not test it: the history is always empty. */
export function provideNoRowAudit(): Provider {
  return { provide: RowAuditService, useValue: { getHistory: () => of([]) } };
}
