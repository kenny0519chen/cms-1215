using System.Data;
using Dapper;

namespace CMS.API.Data;

/// <summary>Maps SQL <c>date</c> columns to <see cref="DateOnly"/>.</summary>
public class DateOnlyTypeHandler : SqlMapper.TypeHandler<DateOnly>
{
    public override void SetValue(IDbDataParameter parameter, DateOnly value)
    {
        parameter.DbType = DbType.Date;
        parameter.Value = value.ToDateTime(TimeOnly.MinValue);
    }

    public override DateOnly Parse(object value) =>
        value is DateOnly date ? date : DateOnly.FromDateTime((DateTime)value);
}

/// <summary>Maps SQL <c>time</c> columns to <see cref="TimeOnly"/>.</summary>
public class TimeOnlyTypeHandler : SqlMapper.TypeHandler<TimeOnly>
{
    public override void SetValue(IDbDataParameter parameter, TimeOnly value)
    {
        parameter.DbType = DbType.Time;
        parameter.Value = value.ToTimeSpan();
    }

    public override TimeOnly Parse(object value) =>
        value is TimeOnly time ? time : TimeOnly.FromTimeSpan((TimeSpan)value);
}
