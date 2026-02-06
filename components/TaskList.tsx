'use client';

import React, { useState, useEffect } from 'react';
import { Task } from '@/types/task';
import { TaskItem } from './TaskItem';
import { TaskForm } from './TaskForm';
import { Button } from './ui/button';
import { Plus, Home, ChevronLeft, ListTodo } from 'lucide-react';
import { 
  addTask, 
  updateTask, 
  deleteTask, 
  getChildTasks,
  getTaskById 
} from '@/lib/storage';

export const TaskList: React.FC = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [currentParentId, setCurrentParentId] = useState<string | null>(null);
  const [parentStack, setParentStack] = useState<(string | null)[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  useEffect(() => {
    const filtered = getChildTasks(currentParentId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTasks(filtered);
  }, [currentParentId]);

  const handleAddTask = (taskData: Omit<Task, 'id' | 'createdAt'>) => {
    const newTask: Task = {
      ...taskData,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    addTask(newTask);
    const filtered = getChildTasks(currentParentId);
    setTasks(filtered);
    setShowForm(false);
  };

  const handleUpdateTask = (taskData: Omit<Task, 'id' | 'createdAt'>) => {
    if (editingTask) {
      updateTask(editingTask.id, taskData);
      const filtered = getChildTasks(currentParentId);
      setTasks(filtered);
      setEditingTask(null);
    }
  };

  const handleToggle = (id: string) => {
    const task = tasks.find(t => t.id === id);
    if (task) {
      updateTask(id, { completed: !task.completed });
      const filtered = getChildTasks(currentParentId);
      setTasks(filtered);
    }
  };

  const handleDelete = (id: string) => {
    if (confirm('Delete this task and all its subtasks?')) {
      deleteTask(id);
      const filtered = getChildTasks(currentParentId);
      setTasks(filtered);
    }
  };

  const handleNavigate = (taskId: string) => {
    setParentStack([...parentStack, currentParentId]);
    setCurrentParentId(taskId);
    setShowForm(false);
    setEditingTask(null);
  };

  const handleBack = () => {
    const newStack = [...parentStack];
    const previous = newStack.pop();
    setParentStack(newStack);
    setCurrentParentId(previous || null);
    setShowForm(false);
    setEditingTask(null);
  };

  const handleHome = () => {
    setCurrentParentId(null);
    setParentStack([]);
    setShowForm(false);
    setEditingTask(null);
  };

  const getCurrentTask = () => {
    return currentParentId ? getTaskById(currentParentId) : null;
  };

  const currentTask = getCurrentTask();

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {parentStack.length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={handleBack}
              className="h-9 w-9"
            >
              <ChevronLeft className="h-5 w-5" />
            </Button>
          )}
          {currentParentId && (
            <Button
              variant="ghost"
              size="icon"
              onClick={handleHome}
              className="h-9 w-9"
            >
              <Home className="h-5 w-5" />
            </Button>
          )}
          <div>
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
              <ListTodo className="h-8 w-8 text-blue-600" />
              {currentTask ? currentTask.title : 'GameTasker'}
            </h1>
            {currentTask?.description && (
              <p className="text-sm text-gray-600 mt-1">{currentTask.description}</p>
            )}
          </div>
        </div>
        <Button
          onClick={() => setShowForm(!showForm)}
          size="default"
          className="gap-2"
        >
          <Plus className="h-4 w-4" />
          Add Task
        </Button>
      </div>

      {/* Add/Edit Form */}
      {(showForm || editingTask) && (
        <TaskForm
          onSubmit={editingTask ? handleUpdateTask : handleAddTask}
          onCancel={() => {
            setShowForm(false);
            setEditingTask(null);
          }}
          parentId={currentParentId}
          initialData={editingTask || undefined}
        />
      )}

      {/* Task List */}
      <div className="space-y-2">
        {tasks.length === 0 ? (
          <div className="text-center py-12 text-gray-500">
            <ListTodo className="h-12 w-12 mx-auto mb-3 opacity-50" />
            <p className="text-lg">No tasks yet</p>
            <p className="text-sm">Click &quot;Add Task&quot; to get started</p>
          </div>
        ) : (
          tasks.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onToggle={handleToggle}
              onDelete={handleDelete}
              onEdit={setEditingTask}
              onNavigate={handleNavigate}
            />
          ))
        )}
      </div>
    </div>
  );
};
