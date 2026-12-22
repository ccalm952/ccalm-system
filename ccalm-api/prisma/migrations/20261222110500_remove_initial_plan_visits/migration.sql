-- 旧的初诊「本次处理」也会生成关联行；新的归属关系只用于复诊，初诊自己的完成状态由 PlanLineCompletion 表达。
DELETE FROM "PlanItemVisit" v
USING "TreatmentPlanItem" i
WHERE v."planItemId" = i."id"
  AND v."recordId" = i."recordId";
