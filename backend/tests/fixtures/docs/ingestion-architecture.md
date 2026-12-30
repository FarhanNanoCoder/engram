# Event Ingestion Architecture

Product analytics events enter Meridian through the `collector` service.

## Pipeline

The collector validates each event against its JSON schema and appends it to the Kafka topic
`events.raw`, partitioned by `account_id`. The `enricher` consumer adds geo and device data and
publishes to `events.enriched`. The `loader` consumer writes micro-batches to ClickHouse every
five seconds.

## Delivery guarantees

Delivery is at-least-once. The loader deduplicates on `event_id` using a ReplacingMergeTree table,
so replaying a partition is safe.

## Failure handling

Events that fail schema validation or enrichment are sent to the `events.dead_letter` topic with
the error reason. An operator replays them with `meridianctl replay --topic events.dead_letter`
after fixing the cause.

## Backpressure

When consumer lag exceeds 100,000 messages the collector starts returning 429 to low-priority
sources.
