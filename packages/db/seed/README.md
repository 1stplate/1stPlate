`exercises.json` is derived from [free-exercise-db](https://github.com/yuhonas/free-exercise-db)
(public domain, Unlicense), trimmed to the fields 1stplate uses. It is loaded
into the `exercise` table on boot as built-in rows with
`source = 'free-exercise-db'`; rows that already exist are left untouched.
