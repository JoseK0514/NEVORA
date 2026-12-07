// Client-safe invitation metadata. Bearer proof/password never belong in these DTOs.
import type {PasswordRejection} from '../password-requirements';
import type { AccessFailure } from '@/lib/company-access/model';
export type InvitationCommand =
 |{action:'ISSUE';operationId:string;expectedEmployeeVersion:string;expectedInvitationRevision:number}
 |{action:'REVOKE';operationId:string;invitationId:string;expectedInvitationRevision:number};
/** Own login identity is disclosed only after a known successful credential commit. */
export type ActivationResult =
 |{state:'activated';employeeId:string}
 |{state:'invalid';passwordReason?:PasswordRejection}
 |{state:'unavailable'|'outcome_unknown'};
export type InvitationStatusResult =
  | { state:'ready'; employeeId:string;employeeVersion:string;
      eligibility:'INVITABLE'|'NO_EMAIL'|'ALREADY_ACTIVATED'|'INACTIVE'|'SELF_ISSUE_DENIED';
      registeredEmailMasked:string|null;invitationRevision:number;
      invitation:null|{id:string;state:'ISSUED'|'CONSUMED'|'REVOKED'|'EXPIRED'|'INVALIDATED';
        issuedAt:string;expiresAt:string;issuerName:string};
      delivery:'UNAVAILABLE'|DeliveryState;
      deliveryAvailable:boolean;
      allowedCommands:('ISSUE'|'REVOKE')[];retryAfterMs:number|null }
  | { state:'unavailable'; reason:AccessFailure };

/** SHOWN_IN_PERSON: issued as a QR code on the Owner's phone (migration 0105); no email carries the link. */
export type DeliveryState='PREPARED'|'PROVIDER_ACCEPTED'|'UNKNOWN'|'FAILED'|'SHOWN_IN_PERSON';

export type InvitationReceipt={operationId:string;invitationId:string;revision:number;
  employeeId:string;action:'ISSUE'|'REVOKE';committedAt:string;
  expiresAt:string|null;delivery:DeliveryState};

export type InvitationResult=
  |{state:'saved';receipt:InvitationReceipt}
  |{state:'limited';retryAfterMs:number}
  |{state:'conflict';reason:'employee_changed'|'invitation_changed'|'changed_replay'}
  |{state:'invalid';fieldErrors:{field:string;message:string}[]}
  |{state:'unavailable';reason:'delivery_unavailable'|'source_unavailable'}
  |{state:'outcome_unknown';operationId:string};
