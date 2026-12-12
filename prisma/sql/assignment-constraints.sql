CREATE UNIQUE INDEX IF NOT EXISTS
    assignment_one_active_per_responder
ON public."Assignment" ("responderId")
WHERE "status" IN (
    'PENDING',
    'ACCEPTED',
    'EN_ROUTE',
    'ON_SITE'
);
