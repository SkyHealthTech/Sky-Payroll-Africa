-- Sky Payroll — Geofence settings on organizations
-- Admins can restrict clock-in/out to within a configurable radius of a set location.

alter table public.organizations
  add column if not exists geo_fence_enabled  boolean         not null default false,
  add column if not exists geo_fence_lat      double precision,
  add column if not exists geo_fence_lng      double precision,
  add column if not exists geo_fence_radius_m integer         not null default 200;

comment on column public.organizations.geo_fence_enabled  is 'When true, clock-in/out requires device location within the configured radius.';
comment on column public.organizations.geo_fence_lat      is 'Latitude of the allowed clock-in location (WGS84).';
comment on column public.organizations.geo_fence_lng      is 'Longitude of the allowed clock-in location (WGS84).';
comment on column public.organizations.geo_fence_radius_m is 'Allowed radius in metres around the geofence centre. Default 200 m.';
