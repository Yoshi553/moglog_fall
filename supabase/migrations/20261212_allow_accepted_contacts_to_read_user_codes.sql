create policy "Users can read codes of accepted contacts"
on public.user_codes
for select
to authenticated
using (
  exists (
    select 1
    from public.follows
    where status = 'accepted'
      and (
        (follower_id = auth.uid() and followee_id = user_codes.user_id)
        or (followee_id = auth.uid() and follower_id = user_codes.user_id)
      )
  )
);
