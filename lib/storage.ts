import { Task } from '@/types/task';

const STORAGE_KEY = 'game-tasker-tasks';

export const getTasks = (): Task[] => {
  if (typeof window === 'undefined') return [];
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : [];
};

export const saveTasks = (tasks: Task[]): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
};

export const addTask = (task: Task): void => {
  const tasks = getTasks();
  tasks.push(task);
  saveTasks(tasks);
};

export const updateTask = (id: string, updates: Partial<Task>): void => {
  const tasks = getTasks();
  const index = tasks.findIndex(t => t.id === id);
  if (index !== -1) {
    tasks[index] = { ...tasks[index], ...updates };
    saveTasks(tasks);
  }
};

export const deleteTask = (id: string): void => {
  const tasks = getTasks();
  // Delete task and all its children recursively
  const toDelete = new Set([id]);
  const findChildren = (parentId: string) => {
    tasks.forEach(task => {
      if (task.parentId === parentId) {
        toDelete.add(task.id);
        findChildren(task.id);
      }
    });
  };
  findChildren(id);
  
  const filtered = tasks.filter(t => !toDelete.has(t.id));
  saveTasks(filtered);
};

export const getTaskById = (id: string): Task | undefined => {
  return getTasks().find(t => t.id === id);
};

export const getChildTasks = (parentId: string | null): Task[] => {
  return getTasks().filter(t => t.parentId === parentId);
};
