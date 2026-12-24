-- Link each payment upload batch to the selected company (site/client).
ALTER TABLE payment_batches
  ADD COLUMN client_id BIGINT UNSIGNED NULL AFTER uploaded_by,
  ADD KEY ix_pay_batch_client (client_id),
  ADD CONSTRAINT fk_pay_batch_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE SET NULL;
