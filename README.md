<p align="center">
  <img src="mlp/assets/guide-icon.svg" alt="" width="78" height="78">
</p>

<h1 align="center">MLP · Machine Learning Path</h1>

<p align="center">
  An offline machine learning study app for Windows and Linux. Follow four course libraries, watch downloaded lectures, open Jupyter labs, and track progress on your computer.
</p>

## Screenshots

![Week 1 of Advanced Learning Algorithms open in the course map](docs/screenshots/course-map.png)

| MIT 6.S191 lecture | Andrew Ng lecture |
| --- | --- |
| ![MIT 6.S191 lecture in MLP’s built-in video player](docs/screenshots/video-player.png) | ![Andrew Ng’s Decision Boundary lecture in MLP’s built-in player](docs/screenshots/andrew-ng-video.png) |
| **Jupyter Notebook** | **Andrew Ng quiz** |
| ![Machine Learning Specialization Decision Boundary lab in Jupyter Notebook](docs/screenshots/jupyter-notebook.png) | ![Classification with Logistic Regression quiz open in the study guide](docs/screenshots/andrew-ng-quiz.png) |

Screenshots use sample progress. [See course search](docs/screenshots/search.png).

## Setup

Full setup installs Jupyter and downloads the course library into `courses/`. Allow about **35 GB** of free space. Run setup again to resume an interrupted download.

### Windows

On Windows 10 or 11 (64-bit x86), clone the project with Git. Run the launcher from the project folder in PowerShell.

```powershell
git clone https://github.com/sickboydroid/mlp-study.git
cd mlp-study
.\start-mlp.cmd
```

The launcher uses an installed Python 3.12 or downloads a portable copy into the project folder. It sets up Jupyter and opens MLP with the course files already on your computer. Run the same command to reopen MLP.

For the full offline library, run `.\start-mlp.cmd -DownloadCourses`. Rerun that command to resume an interrupted download.

### Linux

Install Git and Python 3.12 or newer with `venv` support. On mainstream 64-bit x86 and ARM Linux, setup fetches the video download tools it needs. Open a terminal and run the following.

```sh
git clone https://github.com/sickboydroid/mlp-study.git
cd mlp-study
python3 setup_study_guide.py
python3 ml_learning_path.py
```

After setup, run the last command from the `mlp-study` folder whenever you want to open MLP in your browser. Keep the terminal open while studying. Press **Ctrl+C** to stop MLP.

To browse without running setup, open `ml_learning_path.py` directly with Python. The [download guide](docs/downloads.md) covers smaller downloads and restoring an existing library.

### App-menu shortcut

On Windows, run `.\start-mlp.cmd -InstallShortcut` to add **MLP - Machine Learning Path** to your Start menu. On Linux, run `python3 study_shortcut.py --install` to add MLP to your desktop environment's application menu.

Opening MLP from the shortcut starts the guide in your default browser and resumes the offline course download in the background. To study without starting a course download, run `.\start-mlp.cmd` on Windows or `python3 ml_learning_path.py` on Linux.

Watch live download progress, speed, and estimated time remaining in **Settings → Data & server → Downloads**. Terminal downloads also display progress, and the shortcut keeps a log at `.course-downloads/shortcut-download.log`. To see newly downloaded lessons, use **Settings → Data & server → Stop server**, then open MLP from the shortcut again. Run the install command again if you move the project.

## What’s inside

- **Four course libraries.** Machine Learning Specialization, Deep Learning Specialization, MIT 6.S191, and both fast.ai courses.
- **One place to come back to.** MLP remembers your lesson and local video position. Search across courses and filter by activity type or completion.
- **Practice as you go.** Play downloaded lectures, open local notebooks in Jupyter, and check off lectures, labs, and quizzes.
- **Make it your own.** Open **Settings** to change themes, control Eclipse motion and audio, hide completed activities, and enable standalone lab task sheets. Tasks are off by default.
- **Back up your study data.** Under **Settings → Data & server**, export a JSON backup of progress, history, preferences, and saved positions. Import it to merge progress and restore preferences on another installation.
- **See your study history.** The progress view shows daily activity, totals, and course completion. Progress is saved locally. Study days and streaks roll over at 3 AM local time.
- **Find your next activity.** The orange segment marks the activity Continue opens. Required activities come first, followed by unfinished optional ones.

[Report an issue](https://github.com/sickboydroid/mlp-study/issues) · [Developer notes](docs/maintenance.md)
