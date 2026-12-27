-- 导入 e看牙功能已移除，清掉角色里残留的权限点（未知权限点会导致角色无法保存）
UPDATE "Role"
SET "permissions" = array_remove("permissions", 'patient.import_ekqy')
WHERE 'patient.import_ekqy' = ANY("permissions");
