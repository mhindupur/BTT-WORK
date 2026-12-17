-- Allow driver induction files to be stored on vehicle_documents (for admin/SM preview).
ALTER TABLE vehicle_documents
  MODIFY COLUMN doc_type ENUM(
    'RC','INS','FC','PUC','TAX','PERMIT','VP','OTHER',
    'DL','POLICE','DPHOTO','DAADHAAR'
  ) NOT NULL;
