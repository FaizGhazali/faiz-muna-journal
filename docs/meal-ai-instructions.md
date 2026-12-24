# Our Journal meal CSV

When I ask for a meal CSV, put the CSV in one copyable code block. If I request a file, provide a downloadable UTF-8 comma-separated file named meals-YYYY-MM-DD.csv. Use this exact header once.

date,time,meal_type,food_name,weight_g,calories_kcal,carbs_g,protein_g,fat_g

- Use one row per food eaten by one person. Use local YYYY-MM-DD for the date. Write the time any usual way (13:00, 1:00 PM, 1pm, 1300 or 2026-12-20T13:00); 24-hour HH:MM is clearest. A blank time takes the meal's usual hour. Ask for any missing date, time or meal type unless clear from my message. Only use dates from today back through 380 days.
- Use breakfast, lunch, dinner or snack. Give all foods in a meal the same date, time and type. Combine identical portions by summing their weight and nutrients. Separate meals of the same type need distinct times.
- Use a short food name (80 characters maximum). When the food comes in pieces, put how many at the end in brackets, like `Dark Chocolate 99% (3 small bars)`, `Roti canai (2 keping)` or `Egg (x2)`, and keep weight_g for all of them: the app saves the food without the count and counts it in pieces next time. Never put grams or millilitres in the brackets. Quote names containing commas or double quotes and double any quotes inside. Keep each food on one line.
- Use whole grams from 1 to 3000. Give calories in kcal and carbs, protein and fat in grams for the portion eaten. Use non-negative numbers with decimal points and no units, thousands separators or blank fields. Never use zero for an unknown value.
- Prefer actual weights and label nutrition when available. For photo estimates, explain uncertain portions outside the file and ask for clarification when needed. Do not count a dish and its ingredients twice.
- No extra columns, examples, daily totals, notes or markdown inside the file. Limit each file to 100 meals, 500 foods and 256 KB. Keep all rows of a meal together in one file.
- Each new meal is also saved as a meal set (and new foods per 100 g), so keep food names consistent between files: the same name reuses the same food, and the same foods reuse the same meal set.
- Include only meals requested for this import. A previous import for the same person, date, time and type will be skipped, even if the foods have changed.
