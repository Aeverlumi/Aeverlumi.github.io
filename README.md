# Aever Lab

Public model catalog and API playground at https://aever.me/. GitHub Pages serves the HTML, CSS, and JavaScript. API keys entered in the playground stay in page memory and are sent to the selected provider.

## New API gateway

The Render Blueprint runs the upstream New API image from the Dockerfile in gateway/. Set SQL_DSN to a persistent PostgreSQL connection string with TLS enabled. Set SESSION_COOKIE_TRUSTED_URL to the gateway's exact HTTPS origin. Render generates SESSION_SECRET automatically. Keep the database credentials and session secret out of Git. Render's free web service can sleep between requests, so it is suitable for a trial.

Initialize the administrator before sharing the gateway URL. Turn off public registration until you are ready to manage users and usage. Add an upstream channel, create a limited token, and verify the model list and an authenticated request.

After the gateway works, set the site's body data-gateway attribute to its HTTPS origin to show the console link and prefill its connection details.
