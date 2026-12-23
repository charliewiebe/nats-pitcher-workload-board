# Pitcher workload board (mockup)

A mockup built for the Washington Nationals Forward Deployed Engineer, Performance problem set.

- **What it does:** shows staff each morning how many pitches every pitcher can throw that day and why, and ranks every reliever against each spot in that night's opposing lineup. Pick any date in the 2026 season to see the board as it would have looked that morning, built only from data available up to that day.
- **Data:** real 2026 games from Statcast (Baseball Savant) and the MLB Stats API. Club-only streams (bullpen tracking, arm sensors, wellness) are simulated and labeled as simulated throughout the app.
- **Disclaimer:** not affiliated with, endorsed by or connected to the Washington Nationals or Major League Baseball.

## Running it

It's a static site. Serve the folder with GitHub Pages or any web server (for example `python3 -m http.server`). Opening `index.html` straight from disk may stop the browser from loading `data/data.json`.
