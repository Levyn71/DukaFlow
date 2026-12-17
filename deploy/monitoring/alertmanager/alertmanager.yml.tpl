# Rendered on the VM by deploy/monitoring-setup.sh.
# The Slack webhook from SSM (/dukaflow/monitoring/SLACK_WEBHOOK_URL) replaces the
# single api_url placeholder below. The rendered file is chmod 600 and owned by the
# container user; this template holds no secret.
global:
  resolve_timeout: 5m

route:
  receiver: slack
  group_by: [alertname, severity, component]
  group_wait: 10s
  group_interval: 5m
  repeat_interval: 4h

  routes:
    # Liveness probe for the alerting path itself: must never reach a human.
    - matchers: ['alertname="Watchdog"']
      receiver: watchdog-null
      repeat_interval: 5m

    - matchers: ['severity="critical"']
      receiver: slack
      repeat_interval: 1h

    - matchers: ['severity="warning"']
      receiver: slack
      repeat_interval: 4h

    - matchers: ['severity="info"']
      receiver: slack
      repeat_interval: 12h

inhibit_rules:
  # One outage, one page: a dead API/host silences its own secondary symptoms.
  - source_matchers: ['severity="critical"', 'alertname=~"BackendDown|DatabaseDown|EndpointProbeFailing"']
    target_matchers: ['severity=~"warning|info"']
    equal: ['component']

  # While the database is unreachable the API probe will fail too; keep the database alert.
  - source_matchers: ['alertname="DatabaseDown"']
    target_matchers: ['alertname=~"BackendDown|EndpointProbeFailing"']
    equal: []

receivers:
  - name: watchdog-null

  - name: slack
    slack_configs:
      - api_url: '__SLACK_API_URL__'
        send_resolved: true
        icon_emoji: ':chart_with_upwards_trend:'
        # No `channel:` override: the message goes to the channel bound to the webhook.
        title: >-
          {{ if eq .Status "firing" }}:rotating_light:{{ else }}:white_check_mark:{{ end }}
          [{{ .CommonLabels.severity | toUpper }}] {{ .CommonLabels.alertname }} — DukaFlow
        text: |-
          {{ range .Alerts -}}
          *{{ .Annotations.summary }}*
          {{ .Annotations.description }}
          {{ if .Annotations.runbook_url }}<{{ .Annotations.runbook_url }}|Runbook>{{ end }}
          {{ end -}}
          {{ if eq .Status "resolved" }}_Recovered: {{ .Alerts.Resolved | len }} alert(s) resolved.{{ end }}
        color: >-
          {{ if eq .CommonLabels.severity "critical" }}danger{{ else if eq .CommonLabels.severity "warning" }}warning{{ else }}good{{ end }}
