// Sole synthetic-only qualification caller. Exact pure C23 implementation
// copied by lock-checked native runner; no SDK package/import/network.
import {reconcileReceipts} from './c23-reconcile-receipts.mjs'
export const receiptQualification=Object.freeze({schema:1,qualification:'C25a-synthetic-receipt-only',reconcileReceipts})
export const mixedQualification=Object.freeze({schema:1,qualification:'C25b-synthetic-mixed',reconcileReceipts})
