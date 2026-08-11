-- The "Delivery" feature (page + "delivered" assignment status) has been removed from the app.
-- Reclassify any assignments still sitting at status = 'delivered' as 'completed' so they
-- remain visible and consistent with the remaining status set.
update public.assignments
set status = 'completed', progress = 100
where status = 'delivered';
