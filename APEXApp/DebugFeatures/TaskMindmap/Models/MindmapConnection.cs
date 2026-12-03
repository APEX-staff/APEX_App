using System;
using System.Windows;
using System.Windows.Media;

namespace APEXApp.DebugFeatures.TaskMindmap.Models;

public sealed class MindmapConnection
{
    public MindmapTaskItem FromNode { get; }
    public MindmapTaskItem ToNode { get; }

    public PathGeometry CurveGeometry { get; private set; } = new();
    public PathGeometry ArrowGeometry { get; private set; } = new();
    public GeometryGroup CombinedGeometry { get; private set; } = new();

    public Brush StrokeBrush { get; set; } = new SolidColorBrush(Color.FromArgb(180, 100, 149, 237)); // CornflowerBlue
    public double StrokeThickness { get; set; } = 2.0;

    public MindmapConnection(MindmapTaskItem fromNode, MindmapTaskItem toNode, bool isVertical = false)
    {
        FromNode = fromNode;
        ToNode = toNode;
        Update(isVertical);
    }

    public void Update(bool isVertical = false)
    {
        if (isVertical)
        {
            var start = FromNode.VerticalConnectionStartPoint;
            var end = ToNode.VerticalConnectionEndPoint;

            var lineGeom = new PathGeometry();
            var figure = new PathFigure
            {
                StartPoint = start,
                IsFilled = false
            };

            // Orthogonal line with 90-degree right angles (Vertical: Down -> Horizontal -> Down)
            var midY = start.Y + (end.Y - start.Y) / 2.0;
            figure.Segments.Add(new LineSegment(new Point(start.X, midY), true));
            figure.Segments.Add(new LineSegment(new Point(end.X, midY), true));
            figure.Segments.Add(new LineSegment(end, true));

            lineGeom.Figures.Add(figure);
            CurveGeometry = lineGeom;

            // Arrowhead at top of child node pointing down
            const double arrowLength = 8.0;
            const double arrowHalfWidth = 4.5;

            var arrow = new PathGeometry();
            var arrowFig = new PathFigure
            {
                StartPoint = end,
                IsFilled = true,
                IsClosed = true
            };
            arrowFig.Segments.Add(new LineSegment(new Point(end.X - arrowHalfWidth, end.Y - arrowLength), true));
            arrowFig.Segments.Add(new LineSegment(new Point(end.X, end.Y - arrowLength + 2.0), true));
            arrowFig.Segments.Add(new LineSegment(new Point(end.X + arrowHalfWidth, end.Y - arrowLength), true));
            arrow.Figures.Add(arrowFig);
            ArrowGeometry = arrow;

            var group = new GeometryGroup();
            group.Children.Add(lineGeom);
            group.Children.Add(arrow);
            CombinedGeometry = group;

            StrokeBrush = ToNode.StatusBrush;
        }
        else
        {
            var start = FromNode.ConnectionStartPoint;
            var end = ToNode.ConnectionEndPoint;

            var lineGeom = new PathGeometry();
            var figure = new PathFigure
            {
                StartPoint = start,
                IsFilled = false
            };

            // Orthogonal line with 90-degree right angles (Horizontal: Right -> Vertical -> Right)
            var midX = start.X + (end.X - start.X) / 2.0;
            figure.Segments.Add(new LineSegment(new Point(midX, start.Y), true));
            figure.Segments.Add(new LineSegment(new Point(midX, end.Y), true));
            figure.Segments.Add(new LineSegment(end, true));

            lineGeom.Figures.Add(figure);
            CurveGeometry = lineGeom;

            // Arrowhead at left endpoint pointing right
            const double arrowLength = 9.0;
            const double arrowHalfWidth = 5.0;

            var arrow = new PathGeometry();
            var arrowFig = new PathFigure
            {
                StartPoint = end,
                IsFilled = true,
                IsClosed = true
            };
            arrowFig.Segments.Add(new LineSegment(new Point(end.X - arrowLength, end.Y - arrowHalfWidth), true));
            arrowFig.Segments.Add(new LineSegment(new Point(end.X - arrowLength + 2.0, end.Y), true));
            arrowFig.Segments.Add(new LineSegment(new Point(end.X - arrowLength, end.Y + arrowHalfWidth), true));
            arrow.Figures.Add(arrowFig);
            ArrowGeometry = arrow;

            var group = new GeometryGroup();
            group.Children.Add(lineGeom);
            group.Children.Add(arrow);
            CombinedGeometry = group;

            StrokeBrush = ToNode.StatusBrush;
        }
    }
}
