-- Keep only the primary uses the product supports; older picks fold into Other.
update users
  set use_case = 'other'
  where use_case in ('model_audit', 'teaching', 'policy_review');
