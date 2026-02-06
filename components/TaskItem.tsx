'use client';

import React from 'react';
import { Task, Priority } from '@/types/task';
import { Button } from '@/components/ui/button';
import { 
  CheckCircle2, 
  Circle, 
  ChevronRight, 
  Calendar, 
  Tag, 
  Flag,
  Trash2,
  Edit
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';

interface TaskItemProps {
  task: Task;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onEdit: (task: Task) => void;
  onNavigate: (id: string) => void;
}

const priorityColors: Record<Priority, string> = {
  low: 'text-blue-500',
  medium: 'text-yellow-500',
  high: 'text-orange-500',
  urgent: 'text-red-500',
};

export const TaskItem: React.FC<TaskItemProps> = ({ 
  task, 
  onToggle, 
  onDelete, 
  onEdit,
  onNavigate
}) => {
  return (
    <div className={cn(
      "group flex items-center gap-3 p-3 rounded-lg border bg-white hover:shadow-sm transition-all",
      task.completed ? "border-gray-200 bg-gray-50" : "border-gray-200"
    )}>
      <button
        onClick={() => onToggle(task.id)}
        className="flex-shrink-0 text-gray-400 hover:text-blue-600 transition-colors"
      >
        {task.completed ? (
          <CheckCircle2 className="h-5 w-5 text-green-500" />
        ) : (
          <Circle className="h-5 w-5" />
        )}
      </button>

      <div className="flex-1 min-w-0" onClick={() => onNavigate(task.id)}>
        <div className="flex items-center gap-2">
          <h3 className={cn(
            "font-medium text-gray-900 cursor-pointer hover:text-blue-600",
            task.completed && "line-through text-gray-500"
          )}>
            {task.title}
          </h3>
          <ChevronRight className="h-4 w-4 text-gray-400" />
        </div>
        
        {task.description && (
          <p className={cn(
            "text-sm text-gray-600 mt-1 line-clamp-2",
            task.completed && "text-gray-400"
          )}>
            {task.description}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-gray-500">
          {task.dueDate && (
            <div className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              <span>{format(new Date(task.dueDate), 'MMM dd')}</span>
            </div>
          )}
          
          {task.priority && (
            <div className={cn("flex items-center gap-1", priorityColors[task.priority])}>
              <Flag className="h-3 w-3" />
              <span className="capitalize">{task.priority}</span>
            </div>
          )}
          
          {task.tags && task.tags.length > 0 && (
            <div className="flex items-center gap-1">
              <Tag className="h-3 w-3" />
              <span>{task.tags.join(', ')}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex-shrink-0 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onEdit(task)}
          className="h-8 w-8"
        >
          <Edit className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(task.id)}
          className="h-8 w-8 text-red-600 hover:text-red-700"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
};
