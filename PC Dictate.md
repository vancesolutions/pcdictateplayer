https://www.figma.com/make/krCd8DeTWZdIrHhnmx86Gk/PC-Dictate-Audio-Recorder?t=7JSDogbPd5T1mviu-6 Create a desktop application for Windows named PC Dictate which records audio from the default Windows audio input and plays recorded audio via the default Windows audio output. The application saves recorded audio files to a user-selected local or network Windows directory, and also uploads a copy of the audio files to a Google Drive or Dropbox account, or to an FTP server. The application should include the ability to prompt for the required OAuth 2.0 authorization to connect to Google Drive and Dropbox. 

The application should include a graphical user interface with the following menu items:

1. Setup. This menu should include the following sub-menu items:

A. Default Directory. This item allows users to select a local or network Windows directory where recorded audio files will be saved.

B. Upload Destination. This item allows users to choose as an upload destination either Google Drive or Dropbox or FTP. If Google Drive or Dropbox is selected, a pop-up menu displays with fields for Email Address and Password. If FTP is selected, a pop-up menu displays with fields for FTP Server, FTP Login ID, and Password. The application should include all necessary functionality to connect to all three upload destinations and upload audio files to those destinations. The FTP function should use passive FTP protocol and use port 21.

C. Work Types. This item allows users to create an unlimited number of work types which will be available for users to select when creating a new audio file. The menu should consist of a button labeled Create New Work Type, and when a user clicks on the icon, a 25-character alphanumeric text field displays followed by an icon labeled Save. After a user enters characters into the text field and clicks on Save, the newly created Work Type is displayed and the Create New Work Type button displays to allow users to create additional Work Types as needed. If multiple Work Types are created, all Work Types should be displayed in a list format.

D. Filename Format. This item displays a field labeled Filename Prefix where users can enter up to 25 alphanumeric characters. This character string will be inserted into the filename when the file is saved to the Windows directory selected in Default Directory. In addition to the user-entered character string, the filename should include the month, day, year and time the file was created, as determined by the Windows date and time settings, as well as the length of the audio file in minutes and seconds. The entire filename format should display as Filename Prefix_Month_Day_Year_Minutes-Seconds_Work Type. 

2. Record/Playback. This menu item should include the following user controls:

A. Record New File. This should be represented by a red circle icon. When this icon is selected, a pop-up window should display with a selectable list of all Work Types created in the Work Type sub-menu of the Setup menu. When users select a Work Type, the recording process starts immediately. The record screen should display a bar graph-type display reflecting the volume of the user’s voice as well as a timer displaying the running length of the recording in minutes and seconds.

B. Pause Recording/Resume Recording. This should be represented by an icon consisting of green double bars. When this icon is selected, the recording process should be paused, the word PAUSED should be displayed in a pulsating manner, and the icon should change to the red circle Record icon. When the user clicks on the Record icon  

C. Stop Recording

D. Play From Beginning

E. Pause Playback/Resume Playback

F. Go To End.
