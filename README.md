# GameTasker

A modern, intuitive ToDo list application inspired by TODOIST. Built with Next.js, TypeScript, and Tailwind CSS.

## Features

✅ **Intuitive UI** - Clean, modern interface with smooth interactions
✅ **Infinite Nested Tasks** - Click any task to navigate into it and manage subtasks at any depth
✅ **Task Completion** - Mark tasks as complete/incomplete with visual feedback
✅ **Optional Metadata**:
  - 📅 Due Dates - Set deadlines for your tasks
  - 🏷️ Tags - Organize tasks with custom tags
  - 🚩 Priority Levels - Low, Medium, High, Urgent
  - 📝 Descriptions - Add detailed notes to any task

## Tech Stack

- **Next.js 16** - React framework with App Router
- **TypeScript** - Type-safe development
- **Tailwind CSS v4** - Utility-first CSS framework
- **Lucide React** - Beautiful icon library
- **LocalStorage** - Client-side data persistence

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm, yarn, pnpm, or bun

### Installation

1. Clone the repository
2. Install dependencies:

```bash
npm install
```

3. Run the development server:

```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser

### Build for Production

```bash
npm run build
npm start
```

## Usage

### Adding Tasks

1. Click the "Add Task" button
2. Enter a task name (required)
3. Optionally add:
   - Description
   - Due date
   - Priority level
   - Tags (comma-separated)
4. Click "Add Task" to save

### Managing Tasks

- **Complete/Uncomplete**: Click the circle icon to toggle completion status
- **Navigate into Task**: Click the task title or chevron to view/add subtasks
- **Edit Task**: Hover over a task and click the edit icon
- **Delete Task**: Hover over a task and click the trash icon (also deletes all subtasks)

### Navigation

- **Back Button**: Return to parent task
- **Home Button**: Jump back to the root level
- Tasks show their parent's title when navigating into subtasks

## Architecture

The application follows React best practices with a clean separation of concerns:

- **`/components`** - Reusable React components
  - `TaskList.tsx` - Main task management container
  - `TaskItem.tsx` - Individual task display
  - `TaskForm.tsx` - Task creation/editing form
  - `/ui` - Base UI components (Button, Input, Textarea)
- **`/types`** - TypeScript type definitions
- **`/lib`** - Utility functions and storage logic
- **`/app`** - Next.js App Router pages and layouts

## Data Storage

Tasks are stored in the browser's localStorage, providing persistence across sessions without requiring a backend.

## Future Enhancements

- [ ] Recurrence support (daily, weekly, monthly tasks)
- [ ] Task search and filtering
- [ ] Drag-and-drop reordering
- [ ] Backend integration for cross-device sync
- [ ] Dark mode support
- [ ] Task statistics and insights

## License

MIT
