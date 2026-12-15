const KNOWN_STATES = new Set([
  "draft",
  "submitted",
  "under_review",
  "approved",
  "rejected",
  "cancelled",
]);

const TERMINAL_STATES = new Set(["approved", "rejected", "cancelled"]);

const TRANSITIONS = {
  submit: {
    from: new Set(["draft"]),
    to: "submitted",
    permission: "applications.create",
  },
  start_review: {
    from: new Set(["submitted"]),
    to: "under_review",
    permission: "applications.review",
  },
  approve: {
    from: new Set(["under_review"]),
    to: "approved",
    permission: "approvals.decide",
  },
  reject: {
    from: new Set(["under_review"]),
    to: "rejected",
    permission: "approvals.decide",
  },
  cancel: {
    from: new Set(["draft", "submitted", "under_review"]),
    to: "cancelled",
    permission: "applications.cancel",
  },
};

const PROTECTED_DECISION_FIELDS = new Set([
  "status",
  "decided_at",
  "decision_note",
  "decided_by",
  "decision_actor_id",
  "approval_metadata",
  "rejection_metadata",
]);

function deny(reason) {
  return { allowed: false, reason };
}

function hasPermission(actor, permission) {
  return Array.isArray(actor.permissions) && actor.permissions.includes(permission);
}

function hasTrustedScope(actor, application) {
  if (application.scopeType === "local") {
    return Boolean(actor.trustedTambonId) &&
      actor.trustedTambonId === application.tambonId;
  }
  if (application.scopeType === "central") {
    return hasPermission(actor, "applications.scope.central");
  }
  return false;
}

function actorIsValid(actor) {
  return Boolean(
    actor &&
    actor.isActive === true &&
    typeof actor.userId === "string" &&
    actor.userId.length > 0 &&
    Array.isArray(actor.permissions)
  );
}

export function authorizeApplicationAction({ actor, application, action }) {
  if (!actorIsValid(actor)) return deny("invalid_or_inactive_actor");
  if (!application || typeof application.id !== "string") return deny("invalid_application");
  if (!KNOWN_STATES.has(application.status)) return deny("unknown_application_status");
  if (TERMINAL_STATES.has(application.status)) return deny("terminal_application_state");
  if (!hasTrustedScope(actor, application)) return deny("scope_mismatch");

  if (action === "edit_intake") {
    if (application.status !== "draft") return deny("intake_not_editable");
    if (actor.kind === "applicant" && actor.userId !== application.applicantUserId) {
      return deny("not_application_owner");
    }
    if (actor.kind === "applicant") {
      return { allowed: true, reason: "own_draft_edit" };
    }
    return hasPermission(actor, "applications.update")
      ? { allowed: true, reason: "intake_edit_permission" }
      : deny("missing_applications_update");
  }

  const transition = TRANSITIONS[action];
  if (!transition) return deny("unknown_or_unsupported_action");
  if (!transition.from.has(application.status)) return deny("invalid_state_transition");
  const requiredPermission = action === "submit" && actor.kind === "applicant"
    ? "applications.self_submit"
    : transition.permission;
  if (!hasPermission(actor, requiredPermission)) return deny("missing_required_permission");

  // Generic role labels, including admin, never grant decision authority.
  if ((action === "approve" || action === "reject") &&
      !hasPermission(actor, "approvals.decide")) {
    return deny("explicit_decision_permission_required");
  }

  if (action === "submit" && actor.kind === "applicant" &&
      actor.userId !== application.applicantUserId) {
    return deny("not_application_owner");
  }

  return {
    allowed: true,
    reason: "authorized_transition",
    from: application.status,
    to: transition.to,
    requiredPermission,
  };
}

export function validateIntakePatch(patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return deny("invalid_patch");
  }
  const protectedField = Object.keys(patch).find(key => PROTECTED_DECISION_FIELDS.has(key));
  return protectedField
    ? deny("protected_decision_field")
    : { allowed: true, reason: "intake_patch_shape_valid" };
}

export function getAuthorizationContract() {
  return {
    knownStates: [...KNOWN_STATES],
    terminalStates: [...TERMINAL_STATES],
    transitions: Object.fromEntries(
      Object.entries(TRANSITIONS).map(([action, rule]) => [
        action,
        { from: [...rule.from], to: rule.to, permission: rule.permission },
      ]),
    ),
    protectedDecisionFields: [...PROTECTED_DECISION_FIELDS],
  };
}
