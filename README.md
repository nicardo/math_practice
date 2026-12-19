# Abacus

Practice mental addition and subtraction in a browser. Open `index.html` directly or serve this directory as a static website. No build or account is required to play.

## Practice

- **Questions** uses a fixed set of 1–50 sums. **Timer** counts down from a duration of 1 second to 10 minutes.
- **Level 1** uses three numbers. **Level 2** keeps the original four or five numbers with single-digit changes. **Level 3** uses five or six numbers with two-digit changes.
- Work down each column. Enter the final total and press **Enter** or tap **Next**. Use **Pause** to stop the clock or leave a round.
- Each submitted or skipped question counts toward accuracy. A question still open when the timer runs out is excluded.
- Review the answers and time spent on each question. **Retry missed questions** repeats incorrect and skipped sums without a countdown.

## Privacy

The last 20 round summaries and the sound preference stay in this browser when local storage is available. Open **History** to clear saved results. The app does not request a name or send scores to a server.

## Development

Run `node --test tests/engine.test.cjs` to test the question generator, timer and scoring.

For GitHub Pages, publish the root directory of the `main` branch. All site assets use relative paths so the site works under a project URL.

Nunito and Fredoka are bundled with their [Nunito](fonts/nunito-OFL.txt) and [Fredoka](fonts/fredoka-OFL.txt) license files.
