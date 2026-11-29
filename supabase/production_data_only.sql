[1mDESCRIPTION[0m
  Dumps data or schemas from a database.

TARGET
  Local by default. Pass --remote for the linked project, or --remote=<ref|branch|url>.

[1mUSAGE[0m
  [36msupabase db dump [flags][0m

[1mFLAGS[0m
  [32m--dry-run[0m                      Prints the pg_dump script that would be executed.
  [32m--data-only[0m                    Dumps only data records.
  [32m--use-copy[0m                     Use copy statements in place of inserts.
  [32m--exclude[0m, [32m-x[0m [2mstring[0m           List of schema.tables to exclude from data-only dump.
  [32m--role-only[0m                    Dumps only cluster roles.
  [32m--keep-comments[0m                Keeps commented lines from pg_dump output.
  [32m--file[0m, [32m-f[0m [2mstring[0m              File path to save the dumped contents.
  [32m--remote[=<ref|branch|url>][0m    Target a remote database: the linked project, or [7m--remote=<ref|branch|url>[27m.
  [32m--password[0m, [32m-p[0m [2mstring[0m          Database password for the project selected with --remote. Not used for the local database or a database URL.
  [32m--schema[0m, [32m-s[0m [2mstring[0m            Comma separated list of schema to include.

[1mGLOBAL FLAGS[0m
  [32m--help[0m, [32m-h[0m                                                          Show help information
  [32m--version[0m, [32m-v[0m                                                       Show version information
  [32m--wizard[0m                                                            Start wizard mode for a command
  [32m--completions[0m [2m<bash|zsh|fish|sh>[0m                                    Print shell completion script (choices: bash, zsh, fish, sh)
  [32m--log-level[0m [2m<all|trace|debug|info|warn|warning|error|fatal|none>[0m    Sets the minimum log level (choices: all, trace, debug, info, warn, warning, error, fatal, none)
  [32m--output-format[0m [2mchoice[0m                                              Output format: text, json, or stream-json (NDJSON) (choices: text, json, stream-json) (default: text)
  [32m--output[0m, [32m-o[0m [2mchoice[0m                                                 output format of status variables (choices: env, pretty, json, toml, yaml, table, csv)
  [32m--profile[0m [2mstring[0m                                                    use a specific profile for connecting to Supabase API (default: supabase)
  [32m--debug[0m                                                             output debug logs to stderr
  [32m--workdir[0m [2mstring[0m                                                    path to the directory containing your supabase/ folder; used exactly as given, with no ancestor directory search (defaults to searching upward from the current directory)
  [32m--experimental[0m                                                      enable experimental features
  [32m--network-id[0m [2mstring[0m                                                 use the specified docker network instead of a generated one
  [32m--yes[0m                                                               answer yes to all prompts; hosted changes only accept this flag or SUPABASE_YES exported in your shell, never supabase/.env or another .env file
  [32m--dns-resolver[0m [2mchoice[0m                                               lookup domain names using the specified resolver (choices: native, https) (default: native)
  [32m--agent[0m [2mchoice[0m                                                      Override agent detection: yes, no, or auto (choices: auto, yes, no) (default: auto)
  [32m--stack[0m [2mstring[0m                                                      Select a local stack by name, else by ID or unique ID prefix (defaults to SUPABASE_STACK, else the current project stack).

[1mEXAMPLES[0m
  [2m# Dump data from the local database without schema definitions[0m
  [36msupabase db dump --data-only[0m

  [2m# Dump custom roles from the local database[0m
  [36msupabase db dump --role-only[0m

PERMISSIONS
  Scoped access token:
    May be required (with --remote, without --password):
      database_write
    May be required (with --remote):
      database_pooling_config_read
      projects_read
    May be required:
      branching_development_read for a preview branch
        or branching_production_read for the main branch
    Optional, with --remote, without --password (command still runs without these):
      database_network_bans_read
      database_network_bans_write
    Optional, with --remote (command still runs without these):
      project_admin_read
